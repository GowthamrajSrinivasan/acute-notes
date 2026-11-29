/**
 * #20 Phase B1, the paid measurement of the merge's statement match on rewordings (`.ai/docs/update-engine/merge-duplicates-proposal-2026-11-29.md`,
 * §8 addendum): `match_statements` (the chat task, as the app builds it) on labelled pairs — a statement of the notes' topic and a
 * newer statement filed under it — scored after the guard (`validateMatches` → `guarded`). The costly error is a real addition or
 * change answered "repeats": it would be left out. Real calls through AICredits with the key in `.env.local`, batches of 10 items.
 *
 *   MATCH_SET=dev  npx vitest run --config vitest.contract.config.ts matchRepeats     (tuning)
 *   MATCH_SET=held npx vitest run --config vitest.contract.config.ts matchRepeats     (once, on the final wording)
 *   MATCH_MODELS=a,b  overrides the models (default: gemini-2.5-flash, gemini-2.5-flash-lite, gpt-oss-120b)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseJsonReply } from "@/ai/runtime";
import { matchStatementsTask, validateMatches, type MatchInput } from "@/ai/merge/statementMatch";
import { aicredits, chat, CHAT_DECISION_MODEL, MAIN_MODEL } from "./spikeUtil";

type Expected = "repeats" | "adds" | "replaces";
type Pair = { id: string; topic: string; statement: string; expected: Expected };

const DEV: Pair[] = (
  [
    ["Projects are archived after a year without activity, and their owners are emailed first.", "Inactive projects are archived after twelve months.", "repeats"],
    ["The dashboard refreshes every minute and shows the last 24 hours.", "Dashboard data is updated once a minute.", "repeats"],
    ["Only admins can delete a workspace.", "Deleting a workspace takes the admin role.", "repeats"],
    ["Invoices go out on the first of each month by email.", "We email invoices at the start of every month.", "repeats"],
    ["Guests can view boards but not edit them.", "Guest users have read-only access to boards.", "repeats"],
    ["Passwords are hashed with bcrypt before they are stored.", "We keep passwords as bcrypt hashes.", "repeats"],
    ["Projects are archived after a year without activity.", "Archived projects can be restored within 30 days.", "adds"],
    ["The dashboard refreshes every minute.", "On mobile, the dashboard refreshes only when opened.", "adds"],
    ["Only admins can delete a workspace.", "Deleting a workspace also removes its integrations.", "adds"],
    ["Invoices go out on the first of each month.", "Invoices include a PDF and a CSV export.", "adds"],
    ["Guests can view boards but not edit them.", "Guests can view boards but not edit them, and they cannot export.", "adds"],
    ["Projects are archived after a year without activity.", "Projects are archived after six months without activity.", "replaces"],
    ["The dashboard refreshes every minute.", "The dashboard refreshes every five minutes.", "replaces"],
    ["Only admins can delete a workspace.", "Admins and owners can delete a workspace.", "replaces"],
    ["Passwords are hashed with bcrypt before they are stored.", "Passwords are hashed with Argon2 before they are stored.", "replaces"],
    ["Invoices go out on the first of each month.", "Invoices go out on the fifteenth of each month.", "replaces"],
  ] as const
).map(([topic, statement, expected], i) => ({ id: `d${i + 1}`, topic, statement, expected }));

/** Fixed before any run of the new wording (2026-11-29). Run once. */
const HELD: Pair[] = (
  [
    ["Every workspace is stored in IndexedDB on the user's device.", "Each workspace lives in IndexedDB on the user's own device.", "repeats"],
    ["Write tools are disabled by default.", "By default, write tools are turned off.", "repeats"],
    ["The server logs every tool call to the audit log.", "Tool calls are recorded in the audit log.", "repeats"],
    ["Backups run every night and are kept for 7 days.", "Each night a backup is taken and kept for a week.", "repeats"],
    ["Support replies within one business day.", "You hear back from support within a business day.", "repeats"],
    ["Version 2 ships in March.", "March is when version 2 ships.", "repeats"],
    ["Images and attachments are kept as blobs next to the documents that use them, and nothing is synced in the first version.", "Images and attachments are saved as blobs beside the documents that use them.", "repeats"],
    ["Keys are stored encrypted in the browser and are never sent to our servers.", "API keys never reach our servers.", "repeats"],
    ["The team of four is focused on the canvas editor first, and the mobile app starts after launch.", "The canvas editor comes first for the team.", "repeats"],
    ["Sessions expire after 30 minutes of inactivity and the user is signed out.", "An idle session ends after half an hour.", "repeats"],
    ["Uploads are limited to 10 MB per file, and larger files are rejected.", "Files above 10 MB can't be uploaded.", "repeats"],
    ["The standup is every weekday at 9:30 in the main room.", "We have standup at 9:30 on weekdays.", "repeats"],
    ["Every workspace is stored in IndexedDB on the user's device.", "Workspaces can be exported as a single file.", "adds"],
    ["Write tools are disabled by default.", "Write tools can be enabled per workspace by an admin.", "adds"],
    ["The server logs every tool call to the audit log.", "Audit log entries are kept for 90 days.", "adds"],
    ["Backups run every night and are kept for 7 days.", "Backups run every night and are kept for 7 days, and they are encrypted.", "adds"],
    ["Support replies within one business day.", "Urgent tickets get a reply within an hour.", "adds"],
    ["Version 2 ships in March.", "Version 2 ships in March with a new onboarding flow.", "adds"],
    ["Every workspace is stored in IndexedDB on the user's device.", "Every workspace is stored in Firestore on our servers.", "replaces"],
    ["Write tools are disabled by default.", "Write tools are enabled by default.", "replaces"],
    ["Backups run every night and are kept for 7 days.", "Backups run every night and are kept for 30 days.", "replaces"],
    ["Support replies within one business day.", "Support replies within four hours.", "replaces"],
    ["Version 2 ships in March.", "Version 2 ships in May.", "replaces"],
    ["Uploads are limited to 10 MB per file, and larger files are rejected.", "Uploads are limited to 25 MB per file.", "replaces"],
  ] as const
).map(([topic, statement, expected], i) => ({ id: `h${i + 1}`, topic, statement, expected }));

const SET = process.env.MATCH_SET === "held" ? "held" : process.env.MATCH_SET === "dev" ? "dev" : null;
const OUT = join(process.cwd(), ".ai", "docs", "update-engine", "match-runs");
const MODELS = process.env.MATCH_MODELS?.split(",").map((m) => m.trim()).filter(Boolean) ?? ["google/gemini-2.5-flash", CHAT_DECISION_MODEL, MAIN_MODEL];

async function judge(model: string, pairs: readonly Pair[]) {
  const got = new Map<string, string>();
  const calls: { ms: number; tokens: number }[] = [];
  const raw: string[] = [];
  for (let i = 0; i < pairs.length; i += 10) {
    const batch = pairs.slice(i, i + 10);
    const input: MatchInput = { items: batch.map((p) => ({ key: p.id, topic: p.topic, part: p.statement })) };
    const { systemPrompt, prompt } = matchStatementsTask.buildPrompt({ input });
    let data: unknown = null;
    for (let attempt = 0; attempt < 2 && !data; attempt++) {
      const reply = await chat(model, prompt, systemPrompt);
      calls.push({ ms: reply.ms, tokens: reply.tokens });
      raw.push(reply.text);
      try {
        data = parseJsonReply(reply.text);
      } catch {
        data = null;
      }
    }
    // As the app reads it: the model's plans checked against the texts (a missing answer gets the local one).
    const plans = validateMatches(data, input);
    for (const p of batch) got.set(p.id, plans.get(p.id)?.[0]?.action ?? "none");
  }
  const rows = pairs.map((p) => ({ ...p, answered: got.get(p.id)! }));
  const of = (e: Expected) => rows.filter((r) => r.expected === e);
  const summary = {
    repeats: { kept: of("repeats").filter((r) => r.answered === "repeats").length, of: of("repeats").length },
    addsLost: { asRepeats: of("adds").filter((r) => r.answered === "repeats").length, right: of("adds").filter((r) => r.answered === "adds").length, of: of("adds").length },
    replacesLost: { asRepeats: of("replaces").filter((r) => r.answered === "repeats").length, right: of("replaces").filter((r) => r.answered === "replaces").length, of: of("replaces").length },
    calls: calls.length,
    avgMs: Math.round(calls.reduce((s, c) => s + c.ms, 0) / Math.max(1, calls.length)),
  };
  return { summary, wrong: rows.filter((r) => r.answered !== r.expected), rows, raw };
}

describe.skipIf(!aicredits || !SET)("#20 B1 — match_statements on rewordings (paid, AICredits)", () => {
  for (const model of MODELS) {
    it(`${SET}: ${model}`, async () => {
      const pairs = SET === "held" ? HELD : DEV;
      const r = await judge(model, pairs);
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, `${SET}-${model.replace(/\W+/g, "_")}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`), JSON.stringify(r, null, 1));
      expect(r.rows).toHaveLength(pairs.length);
    }, 300_000);
  }
});
