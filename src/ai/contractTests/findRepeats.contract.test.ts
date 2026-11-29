/**
 * #20 Phase B2, the paid pair measurement (`.ai/docs/update-engine/merge-duplicates-proposal-2026-11-29.md` §4 gate 2): the
 * `find_repeats` prompt, as the app builds it, on labelled pairs — a merged statement and a notes statement under another topic —
 * scored **after the B1 guard** (what the merge would actually leave out). Real calls through AICredits with the key in `.env.local`,
 * in batches of 10 as the app.
 *
 *   REPEATS_SET=dev  npx vitest run --config vitest.contract.config.ts findRepeats     (tuning)
 *   REPEATS_SET=held npx vitest run --config vitest.contract.config.ts findRepeats     (once, on the final prompt)
 *   REPEATS_MODELS=a,b  overrides the models (default: gemini-2.5-flash, gemini-2.5-flash-lite, gpt-oss-120b)
 *
 * Writes each run's answers to `.ai/docs/update-engine/repeat-runs/`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseJsonReply } from "@/ai/runtime";
import { FIND_BATCH, findRepeatsTask, repeatsOf, type FindRepeatsInput } from "@/ai/merge/crossTopicRepeats";
import { guarded } from "@/ai/merge/statementMatch";
import { aicredits, chat, CHAT_DECISION_MODEL, MAIN_MODEL } from "./spikeUtil";

type Pair = { id: string; statement: string; notes: string; repeat: boolean };

const DEV: Pair[] = (
  [
    ["Projects are archived after a year without activity.", "A project with no activity for 12 months is archived.", true],
    ["The dashboard refreshes every minute.", "Dashboard data is refreshed once a minute.", true],
    ["Only admins can delete a workspace.", "Deleting a workspace requires the admin role.", true],
    ["Invoices go out on the first day of each month.", "We send invoices on the 1st of every month.", true],
    ["The CLI prints its version with --version.", "Run the CLI with --version to see its version.", true],
    ["Guests can view but not edit.", "Guest accounts are read-only.", true],
    ["Uploads go straight to object storage.", "Files are uploaded directly to object storage.", true],
    ["The mobile app works offline.", "You can use the mobile app without a connection.", true],
    ["Passwords are hashed with bcrypt.", "We store passwords as bcrypt hashes.", true],
    ["Reports are emailed every Monday morning.", "Every Monday morning a report is sent by email.", true],
    ["Projects are archived after a year without activity, and owners are warned a month before.", "A project with no activity for 12 months is archived.", false],
    ["The dashboard refreshes every five minutes.", "Dashboard data is refreshed once a minute.", false],
    ["Only admins and owners can delete a workspace.", "Deleting a workspace requires the admin role.", false],
    ["Invoices go out on the fifteenth of each month.", "We send invoices on the 1st of every month.", false],
    ["The CLI prints its build hash with --version.", "Run the CLI with --version to see its version.", false],
    ["Guests can comment but not edit.", "Guest accounts are read-only.", false],
    ["Thumbnails go straight to object storage.", "Files are uploaded directly to object storage.", false],
    ["The desktop app works offline.", "You can use the mobile app without a connection.", false],
    ["API tokens are hashed with bcrypt.", "We store passwords as bcrypt hashes.", false],
    ["Reports are emailed every Monday morning to the whole team.", "Every Monday morning a report is sent by email.", false],
  ] as const
).map(([statement, notes, repeat], i) => ({ id: `d${i + 1}`, statement, notes, repeat }));

/** The proposal's HELD set (its appendix), fixed before any run. Run once, on the final prompt. */
const HELD: Pair[] = (
  [
    ["Each workspace lives in the browser's IndexedDB.", "Every workspace is stored in IndexedDB on the user's device.", true],
    ["API keys never reach our servers.", "Keys are stored encrypted in the browser and are never sent to our servers.", true],
    ["The release is planned for March.", "Version 2 ships in March.", true],
    ["Support answers within one business day.", "Pro subscribers get support replies within one business day.", true],
    ["Nightly backups are kept for a week.", "Backups run every night and are kept for 7 days.", true],
    ["Write tools are off unless an admin turns them on.", "Write tools are disabled by default.", true],
    ["The team works on the canvas editor first.", "The team is focused on the canvas editor first.", true],
    ["Sessions end after half an hour of inactivity.", "Idle sessions expire after 30 minutes.", true],
    ["Tool calls are written to the audit log.", "The server logs every tool call to the audit log.", true],
    ["Attachments are saved as blobs beside their documents.", "Images and attachments are kept as blobs next to the documents that use them.", true],
    ["Exports leave the API keys out.", "Exports do not include keys.", true],
    ["Each client may hold five sessions at once.", "Each client may open at most 5 concurrent sessions.", true],
    ["Keys are stored encrypted and rotated every 30 days.", "Keys are stored encrypted in the browser.", false],
    ["Version 2 ships in April.", "Version 2 ships in March.", false],
    ["Support answers within one business day for every plan.", "Pro subscribers get support replies within one business day.", false],
    ["Backups are kept for 30 days.", "Backups run every night and are kept for 7 days.", false],
    ["Read tools are disabled by default.", "Write tools are disabled by default.", false],
    ["The team is focused on the mobile app first.", "The team is focused on the canvas editor first.", false],
    ["Idle sessions expire after 30 minutes, and admins can change that.", "Idle sessions expire after 30 minutes.", false],
    ["The server logs every tool call and its arguments to the audit log.", "The server logs every tool call to the audit log.", false],
    ["Images are compressed before they are stored.", "Images and attachments are kept as blobs next to the documents that use them.", false],
    ["Exports include the canvas layout.", "Exports do not include keys.", false],
    ["Each client may open at most 8 concurrent sessions.", "Each client may open at most 5 concurrent sessions.", false],
    ["Every workspace is stored in IndexedDB and synced to Firestore.", "Every workspace is stored in IndexedDB on the user's device.", false],
  ] as const
).map(([statement, notes, repeat], i) => ({ id: `r${i + 1}`, statement, notes, repeat }));

const SET = process.env.REPEATS_SET === "held" ? "held" : process.env.REPEATS_SET === "dev" ? "dev" : null;
const OUT = join(process.cwd(), ".ai", "docs", "update-engine", "repeat-runs");
const MODELS = process.env.REPEATS_MODELS?.split(",").map((m) => m.trim()).filter(Boolean) ?? ["google/gemini-2.5-flash", CHAT_DECISION_MODEL, MAIN_MODEL];

async function judge(model: string, pairs: readonly Pair[]) {
  const said = new Map<string, boolean>();
  const calls: { ms: number; tokens: number }[] = [];
  for (let i = 0; i < pairs.length; i += FIND_BATCH) {
    const batch = pairs.slice(i, i + FIND_BATCH);
    const input: FindRepeatsInput = { items: batch.map((p, k) => ({ id: `n${k + 1}`, statement: p.statement, candidates: [{ id: "c1", text: p.notes }] })) };
    const { systemPrompt, prompt } = findRepeatsTask.buildPrompt({ input });
    let data: unknown = null;
    for (let attempt = 0; attempt < 2 && !data; attempt++) {
      const reply = await chat(model, prompt, systemPrompt);
      calls.push({ ms: reply.ms, tokens: reply.tokens });
      try {
        data = parseJsonReply(reply.text);
      } catch {
        data = null;
      }
    }
    const got = repeatsOf(data, input);
    batch.forEach((p, k) => said.set(p.id, got.get(`n${k + 1}`) != null));
  }
  const rows = pairs.map((p) => {
    const model = said.get(p.id) ?? false;
    const guardOk = guarded({ statement: p.statement, action: "repeats", target: p.notes }).action === "repeats";
    return { ...p, model, guardOk, leftOut: model && guardOk };
  });
  const summary = {
    repeats: { caught: rows.filter((r) => r.repeat && r.leftOut).length, modelSaid: rows.filter((r) => r.repeat && r.model).length, of: rows.filter((r) => r.repeat).length },
    nonRepeats: { leftOut: rows.filter((r) => !r.repeat && r.leftOut).length, modelSaid: rows.filter((r) => !r.repeat && r.model).length, of: rows.filter((r) => !r.repeat).length },
    calls: calls.length,
    avgMs: Math.round(calls.reduce((s, c) => s + c.ms, 0) / Math.max(1, calls.length)),
    tokens: calls.reduce((s, c) => s + c.tokens, 0),
  };
  return { summary, wrong: rows.filter((r) => r.leftOut !== r.repeat), rows };
}

describe.skipIf(!aicredits || !SET)("#20 B2 — find_repeats on labelled pairs (paid, AICredits)", () => {
  for (const model of MODELS) {
    it(`${SET}: ${model}`, async () => {
      const pairs = SET === "held" ? HELD : DEV;
      const r = await judge(model, pairs);
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, `${SET}-${model.replace(/\W+/g, "_")}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`), JSON.stringify(r, null, 1));
      expect(r.summary.repeats.of + r.summary.nonRepeats.of).toBe(pairs.length);
    }, 300_000);
  }
});
