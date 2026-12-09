/**
 * Latency of note creation and update against a real model (performance audit 2026-11-22). Times what a user waits for:
 * a one-part note (click Visualize → review bar), a multi-section note, an update that edits one section, removes one and
 * adds one (click Update → review bar), and each Accept (click → "Added"); plus every model call's own duration as the
 * browser saw it. It asserts nothing about the calls made: the same spec runs on code before and after a change.
 *
 * `LATENCY_OUT=<file>` appends one JSON line per step; `LATENCY_LABEL` names the build being measured.
 * Run only through `npm run test:e2e:ai` (asks before running), e.g.
 *   LATENCY_OUT=… LATENCY_LABEL=after npm run test:e2e:ai -- --yes --provider=openrouter --trace off --output <dir> e2e/ai/latency.spec.ts
 */
import { appendFileSync, readFileSync } from "node:fs";
import { expect, test, type Page, type Request } from "@playwright/test";
import { action, aiTaskOf, openApp, openAskAI, recordAIRequests } from "../helpers";
import { connectAI } from "../aiProvider";
import { AI_TIMEOUT, nothingChanged, reviewBar, updateDialog, visualizeDialog } from "../aiReview";

test.describe.configure({ mode: "serial", timeout: 900_000 });

const PROSE =
  "Our checkout has a web client that calls a Checkout API over HTTPS. The API writes orders to an Orders database " +
  "and charges cards through a third-party payment gateway. When the gateway times out, the API retries, which has " +
  "caused double charges. We plan to add idempotency keys derived from the order id so a retry can never charge twice.";
const PRICING = readFileSync(new URL("./fixtures/pricingAnswer.md", import.meta.url), "utf8");
/** One section edited, one removed ("Think in AI actions"), one added ("Support"). */
const PRICING_UPDATED =
  PRICING.replace("median, P90 and P95 cost per user", "median, P90, P95 and P99 cost per user").replace(/# Think in AI actions, not prompts[\s\S]*?(?=# The pricing UX)/, "") +
  "\n# Support\n\nSupport answers within one working day; Pro users get priority email and a shared Slack channel.\n";

let page: Page;
let aiRequests: Request[];
let calls: { task: string; ms: number; status: number }[] = [];

function record(step: string, ms: number, extra: Record<string, unknown> = {}) {
  const line = { label: process.env.LATENCY_LABEL ?? "", step, ms: Math.round(ms), calls: calls.map((c) => ({ ...c })), ...extra };
  test.info().annotations.push({ type: step, description: `${line.ms} ms; ${calls.map((c) => `${c.task} ${c.ms}`).join(", ")}` });
  if (process.env.LATENCY_OUT) appendFileSync(process.env.LATENCY_OUT, `${JSON.stringify(line)}\n`);
}

/** Opens Visualize with `text` as new notes (never "Merge into existing notes", the default once the canvas has notes). */
async function visualizeAsNew(p: Page, text: string): Promise<number> {
  await p.getByRole("button", { name: "More", exact: true }).click();
  await p.getByRole("menuitem", { name: "Visualize content…" }).click();
  await visualizeDialog(p).getByRole("textbox").fill(text);
  const asNew = visualizeDialog(p).getByRole("radio", { name: "Add as new notes" });
  if (await asNew.waitFor({ timeout: 4_000 }).then(() => true, () => false)) await asNew.check();
  aiRequests.length = 0;
  calls = [];
  const t0 = Date.now();
  await visualizeDialog(p).getByRole("button", { name: "Visualize", exact: true }).click();
  await expect(reviewBar(p)).toBeVisible({ timeout: AI_TIMEOUT * 2 });
  return Date.now() - t0;
}

async function acceptAll(p: Page): Promise<number> {
  const t0 = Date.now();
  await reviewBar(p).getByRole("button", { name: "Accept all" }).click();
  await expect(reviewBar(p)).toBeHidden({ timeout: 60_000 });
  return Date.now() - t0;
}

const sceneIds = (p: Page) => p.evaluate(() => (window as unknown as { __acuteDev: { api: { getSceneElements(): { id: string }[] } } }).__acuteDev.api.getSceneElements().map((e) => e.id));

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  aiRequests = recordAIRequests(page);
  page.on("requestfinished", (r) => {
    if (!new URL(r.url()).pathname.startsWith("/api/ai/") || r.method() !== "POST") return;
    void r.response().then((res) => calls.push({ task: aiTaskOf(r) ?? "?", ms: Math.round(r.timing().responseEnd), status: res?.status() ?? 0 }));
  });
  await openApp(page);
  await connectAI(page);
});

test.afterAll(async () => {
  await page?.context().close();
});

test("latency: one-part note, multi-section note, update, accepts", async () => {
  // 1. A one-part note.
  const one = await visualizeAsNew(page, PROSE);
  record("create one-part", one);
  record("accept one-part", await acceptAll(page));

  // 2. A multi-section note.
  const before = new Set(await sceneIds(page));
  const multi = await visualizeAsNew(page, PRICING);
  record("create multi-section", multi);
  record("accept multi-section", await acceptAll(page));
  const block = await page.evaluate((known) => {
    type El = { id: string; customData?: { acute?: { kind?: string } } };
    const els = (window as unknown as { __acuteDev: { api: { getSceneElements(): El[] } } }).__acuteDev.api.getSceneElements();
    return els.find((e) => !known.includes(e.id) && e.customData?.acute?.kind === "rich-block")?.id ?? "";
  }, [...before]);
  expect(block).not.toBe("");

  // 3. An update: one section edited, one removed, one added.
  await page.keyboard.press("Escape");
  const surface = await openAskAI(page, block);
  await (await action(surface, "Update from new content")).click();
  await updateDialog(page).getByRole("textbox").fill(PRICING_UPDATED);
  aiRequests.length = 0;
  calls = [];
  const t0 = Date.now();
  await updateDialog(page).getByRole("button", { name: "Update", exact: true }).click();
  await expect(reviewBar(page).or(nothingChanged(page))).toBeVisible({ timeout: AI_TIMEOUT * 2 });
  record("update edit+remove+add", Date.now() - t0);
  if (await reviewBar(page).isVisible()) record("accept update", await acceptAll(page));
});
