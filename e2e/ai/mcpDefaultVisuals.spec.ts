/**
 * Does a real MCP client make intelligent-UI cards BY DEFAULT? (2026-12-15)
 *
 * The Step 8 spec (`mcpLayoutClient.spec.ts`) names each tool and layout in its prompt, so it proves the tools work, not
 * that a client chooses them. This spec gives the client (the Claude Code CLI, on the signed-in user's subscription) a
 * NEUTRAL request: "turn these meeting notes into notes on the canvas", naming no tool, no layout and no component. The
 * notes hold six shapes of content, each with a natural card: one key idea (IdeaCard), a process (FlowDiagram), a
 * history (Timeline), a choice between options (DecisionCard), a comparison (ComparisonTable) and a caveat (Callout).
 * Whatever the client does comes only from what the MCP server tells it (instructions, tool descriptions, grammar).
 *
 * Setup: an AI-managed canvas, MCP access on, "Allow intelligent UI" left at its default (on since 2026-12-15; the spec
 * checks it starts ticked and doesn't tick it), auto-accept at its default (on). The spec plays the
 * user and accepts anything left for review. It records which tools were called, which components each layout used and
 * what landed on the canvas (`report.json`), then asserts the target: the grammar was read, and at least 5 of the 6
 * components were used.
 *
 * Costs the CLI's usage (not the app's AI credit): REFUSES to run unless `MCP_CLIENT_RUN_APPROVED_BY` says who approved
 * it. Switches MCP access on (off again at the end): run it only against a dev server bound to loopback
 * (`npx next dev -H 127.0.0.1`).
 *
 *   MCP_CLIENT_RUN_APPROVED_BY="<name>" ACUTE_AI_E2E=1 MCP_CLIENT_RUN_OUT=<dir> \
 *     npx playwright test --project=ai --no-deps --trace off --output <dir> e2e/ai/mcpDefaultVisuals.spec.ts
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page, type Route } from "@playwright/test";
import { openApp } from "../helpers";

const APPROVED_BY = (process.env.MCP_CLIENT_RUN_APPROVED_BY ?? "").trim();
const OUT = path.resolve(process.env.MCP_CLIENT_RUN_OUT ?? "test-results/mcp-default-visuals");
const ENDPOINT = "http://localhost:3000/api/mcp";
/** The name users give the server (`claude mcp add … acute-notes`), so tool names match the setup text. */
const SERVER = "acute-notes";
const MODEL = process.env.MCP_CLIENT_MODEL ?? "";
const CLIENT_TIMEOUT_MS = 10 * 60_000;

const NOTES = `Platform sync - the new job scheduler

- The one rule: every job is idempotent, so a retry can never charge a customer twice.
- How a job runs: the API accepts the request, the scheduler queues it, a worker picks it up, the worker writes the result, then the API notifies the caller.
- History: in March 2025 we ran cron scripts; in August 2025 an outage dropped 1,200 jobs; in January 2026 we moved to the queue-based scheduler; in June 2026 we added per-tenant quotas.
- Which queue: we looked at Kafka (high throughput, but heavy to operate), SQS (fully managed, but a 256 KB message limit) and Redis Streams (simple and fast, but bound by memory). We chose SQS because nobody on the team wants to run brokers.
- Plans: Free gets 100 jobs a day and 1 worker; Team gets 10,000 jobs a day and 5 workers; Enterprise gets unlimited jobs and dedicated workers.
- Watch out: retries stop after 5 attempts, and a job that runs longer than 15 minutes is killed without a retry.`;

/** Neutral on purpose: no tool, layout or component is named. */
const PROMPT = `You're connected to my notes app, Acute Notes, through its MCP server. Turn the meeting notes below into notes on the canvas I have open, so I can scan them and study them later. Do it the way that works best in this app. When you're done, tell me in one line what you made.

${NOTES}`;

/** The component each part of the notes suits. */
const EXPECTED = ["IdeaCard", "FlowDiagram", "Timeline", "DecisionCard", "ComparisonTable", "Callout"] as const;

type Dev = {
  api: { getSceneElements(): { id: string; type: string; isDeleted?: boolean; frameId?: string | null; customData?: { acute?: { kind?: string; blockType?: string; documentId?: string } } }[] };
  store: { get(id: string): { layout?: { lang: string } } | null };
  callStats(clear?: boolean): Promise<{ records: { task: string }[] }>;
};
const dev = <T, A = undefined>(p: Page, fn: (d: Dev, a: A) => T | Promise<T>, arg?: A) =>
  p.evaluate(({ f, a }) => new Function("d", "a", `return (${f})(d, a)`)((window as unknown as { __acuteDev: Dev }).__acuteDev, a), { f: fn.toString(), a: arg }) as Promise<T>;

const review = (p: Page) => p.getByRole("region", { name: "AI changes to review" });
const moreMenu = (p: Page) => p.getByRole("menu", { name: "More" });

async function openMcpAccess(page: Page) {
  await page.getByRole("button", { name: "More", exact: true }).click();
  await moreMenu(page).getByRole("menuitem", { name: "MCP access" }).click();
  return page.getByRole("dialog", { name: "MCP access" });
}

const rootOf = (lang: string) => /^\s*root\s*=\s*([A-Za-z]+)\s*\(/m.exec(lang)?.[1] ?? null;
const componentsIn = (lang: string) => [...new Set([...lang.matchAll(/\b([A-Z][A-Za-z]+)\s*\(/g)].map((m) => m[1]!))];

/** Runs the Claude Code CLI from an empty folder against the canvas's MCP server; resolves with its stream-json lines. */
function runClient(mcpConfig: string): Promise<{ code: number | null; lines: string[]; stderr: string }> {
  const args = ["-p", PROMPT, "--mcp-config", mcpConfig, "--strict-mcp-config", "--allowedTools", `mcp__${SERVER}`, "--output-format", "stream-json", "--verbose", "--no-session-persistence"];
  if (MODEL) args.push("--model", MODEL);
  const cwd = mkdtempSync(path.join(tmpdir(), "acute-mcp-default-"));
  return new Promise((resolve) => {
    const child = spawn(process.platform === "win32" ? "claude.exe" : "claude", args, { cwd, stdio: ["ignore", "pipe", "pipe"], shell: false });
    const lines: string[] = [];
    let buf = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => {
      buf += d.toString("utf8");
      const parts = buf.split("\n");
      buf = parts.pop() ?? "";
      lines.push(...parts.filter((l) => l.trim()));
    });
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString("utf8")));
    const timer = setTimeout(() => child.kill(), CLIENT_TIMEOUT_MS);
    child.on("close", (code) => {
      clearTimeout(timer);
      if (buf.trim()) lines.push(buf.trim());
      resolve({ code, lines, stderr });
    });
  });
}

test.describe("A real MCP client, asked neutrally, makes intelligent-UI cards by default (paid)", () => {
  test.skip(!APPROVED_BY, "MCP_CLIENT_RUN_APPROVED_BY is not set: this run uses the Claude Code CLI's paid usage and needs the user's approval");
  test.setTimeout(CLIENT_TIMEOUT_MS + 120_000);

  test("neutral meeting notes become cards using the card library", async ({ page }) => {
    mkdirSync(OUT, { recursive: true });
    const consoleErrors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(`console: ${m.text()}`);
    });
    page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));
    await page.setViewportSize({ width: 1700, height: 1050 });
    await openApp(page);

    // The canvas's own AI must stay idle: count any request to it.
    const aiRequests: string[] = [];
    let counting = false;
    await page.route("**/api/ai/**", async (route: Route) => {
      if (counting) aiRequests.push(new URL(route.request().url()).pathname);
      return route.fulfill({ status: 200, json: [] });
    });

    await page.getByRole("button", { name: "More", exact: true }).click();
    await moreMenu(page).getByRole("menuitem", { name: /^AI-managed notes/ }).click();

    const dialog = await openMcpAccess(page);
    await dialog.getByRole("radio", { name: "On" }).click();
    await expect(dialog.getByRole("status")).toContainText("Ready");
    await dialog.getByRole("radio", { name: "Read and propose changes" }).click();
    // On by default (2026-12-15): left as a new workspace has it, not ticked by the spec.
    await expect(dialog.getByRole("checkbox", { name: /^Allow intelligent UI/ })).toBeChecked();
    await dialog.getByRole("button", { name: "Show" }).click();
    const token = (await dialog.getByLabel("Token", { exact: true }).textContent())!.trim();
    await dialog.getByRole("button", { name: "Done" }).click();

    // The token lives only in this config, deleted after the run (and revoked when MCP access goes off).
    const config = path.join(OUT, "client.mcp.json");
    writeFileSync(config, JSON.stringify({ mcpServers: { [SERVER]: { type: "http", url: ENDPOINT, headers: { Authorization: `Bearer ${token}` } } } }));
    await dev(page, (d) => d.callStats(true));
    counting = true;

    // The user: accept anything left for review (auto-accept applies additive changes at once).
    const reviewed: string[] = [];
    let running = true;
    const accepting = (async () => {
      while (running) {
        if (await review(page).isVisible().catch(() => false)) {
          reviewed.push(((await review(page).textContent().catch(() => "")) ?? "").replace(/\s+/g, " ").trim().slice(0, 200));
          await review(page).getByRole("button", { name: /^Accept all/ }).click().catch(() => undefined);
          await expect(review(page)).toBeHidden({ timeout: 5000 }).catch(() => undefined);
        }
        await page.waitForTimeout(400);
      }
    })();

    const started = Date.now();
    const client = await runClient(config);
    running = false;
    await accepting;
    rmSync(config, { force: true });
    writeFileSync(path.join(OUT, "client-stream.jsonl"), client.lines.join("\n"));
    if (client.stderr) writeFileSync(path.join(OUT, "client-stderr.txt"), client.stderr);

    const events = client.lines.flatMap((l) => {
      try {
        return [JSON.parse(l) as Record<string, unknown>];
      } catch {
        return [];
      }
    });
    type Use = { type: string; name?: string; input?: Record<string, unknown> };
    const uses = events.flatMap((e) => (e.type === "assistant" ? ((e.message as { content?: Use[] })?.content ?? []).filter((c) => c.type === "tool_use") : []));
    const short = (n: string) => n.replace(`mcp__${SERVER}__`, "");
    const toolCalls = uses.map((u) => short(u.name ?? ""));
    const toolCounts = toolCalls.reduce<Record<string, number>>((m, t) => ((m[t] = (m[t] ?? 0) + 1), m), {});
    const sentLayouts = uses
      .filter((u) => /(create|update)_layout_card$/.test(u.name ?? "") && typeof u.input?.lang === "string")
      .map((u) => ({ tool: short(u.name!), root: rootOf(u.input!.lang as string), components: componentsIn(u.input!.lang as string) }));
    const plans = uses
      .filter((u) => (u.name ?? "").endsWith("render_visual_plan"))
      .map((u) => {
        const plan = u.input?.plan as { template?: string; nodes?: { type?: string }[] } | undefined;
        return { template: plan?.template ?? null, nodeTypes: (plan?.nodes ?? []).map((n) => n.type ?? "?") };
      });
    const result = events.find((e) => e.type === "result") as { total_cost_usd?: number; num_turns?: number; result?: string } | undefined;

    await page.waitForTimeout(4000);
    const scene = await dev(page, (d) => {
      const els = d.api.getSceneElements().filter((e) => !e.isDeleted);
      const blocks = els.flatMap((e) => {
        const a = e.customData?.acute;
        if (!a?.documentId) return [];
        return [{ id: e.id, kind: a.kind ?? null, blockType: a.blockType ?? null, layout: d.store.get(a.documentId)?.layout?.lang ?? null }];
      });
      return {
        blocks,
        frames: els.filter((e) => e.type === "frame").length,
        shapes: els.filter((e) => ["rectangle", "ellipse", "diamond"].includes(e.type) && !e.customData?.acute?.documentId).length,
        arrows: els.filter((e) => e.type === "arrow").length,
      };
    });
    const { records } = await dev(page, (d) => d.callStats());
    await page.screenshot({ path: path.join(OUT, "final.png") });

    const landedLayouts = scene.blocks.filter((b) => b.layout).map((b) => ({ id: b.id, root: rootOf(b.layout!), components: componentsIn(b.layout!) }));
    const used = new Set(landedLayouts.flatMap((l) => l.components));
    const coverage = Object.fromEntries(EXPECTED.map((c) => [c, used.has(c)]));
    const report = {
      approvedBy: APPROVED_BY,
      client: "Claude Code CLI (signed-in subscription)",
      model: MODEL || "CLI default",
      exitCode: client.code,
      seconds: Math.round((Date.now() - started) / 1000),
      clientCostUsdAsReported: result?.total_cost_usd ?? null,
      turns: result?.num_turns ?? null,
      toolCounts,
      toolCalls,
      sentLayouts,
      plans,
      landed: {
        layoutCards: landedLayouts,
        plainBlocks: scene.blocks.filter((b) => !b.layout).map((b) => `${b.kind}/${b.blockType}`),
        frames: scene.frames,
        shapes: scene.shapes,
        arrows: scene.arrows,
      },
      coverage,
      coverageCount: `${Object.values(coverage).filter(Boolean).length}/${EXPECTED.length}`,
      reviewed,
      inAppAiRequests: aiRequests,
      inAppModelCalls: records.map((r) => r.task),
      consoleErrors,
      finalLine: result?.result ?? null,
    };
    writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));

    expect(client.code, client.stderr.slice(0, 2000)).toBe(0);
    expect(aiRequests).toEqual([]);
    expect(records).toEqual([]);
    // The target: the client found the card library on its own and used it for the content's shapes.
    expect(toolCalls).toContain("get_layout_grammar");
    expect(Object.values(coverage).filter(Boolean).length, JSON.stringify(coverage)).toBeGreaterThanOrEqual(5);
  });

  test.afterEach(async ({ page }) => {
    const off = await openMcpAccess(page).catch(() => null);
    if (!off) return;
    await off.getByRole("radio", { name: "Off" }).click().catch(() => undefined);
    await off.getByRole("button", { name: "Done" }).click().catch(() => undefined);
  });
});
