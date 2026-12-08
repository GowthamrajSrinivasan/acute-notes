/**
 * #20, the "unclear change" step: the paid measurement of `relate_change` (the prompt as the app builds it) on labelled pairs — a
 * card sentence in its own wording and what the source now says — scored after the exact-once rule (`patchFor`), as the app applies
 * it: right when the card reads exactly the expected sentence afterwards (or is left unchanged where nothing should change). The
 * costly error is an edit that changes the card wrongly. Real calls through AICredits with the key in `.env.local`.
 *
 *   CHANGE_SET=dev|held  [CHANGE_MODELS=a,b]  npx vitest run --config vitest.contract.config.ts relateChange
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { applyClaimEdits, blockPlainText } from "@/ai/changes/claimPatch";
import { parseJsonReply } from "@/ai/runtime";
import { CHANGE_BATCH, editsOf, patchFor, relateChangeTask, type RelateChangeInput } from "@/ai/reconcile/unclearChange";
import type { RichContent } from "@/domain/types";
import { aicredits, chat, CHAT_DECISION_MODEL, MAIN_MODEL } from "./spikeUtil";

type Pair = { id: string; card: string; now: string; expected: string };

const DEV: Pair[] = (
  [
    ["The gateway retries requests exactly five times.", "Retries happen three times.", "The gateway retries requests exactly three times."],
    ["Users get a two-week free trial.", "The trial lasts 30 days.", "Users get a 30-day free trial."],
    ["Our CI pipeline builds everything on Node 20.", "Builds run on Node 22.", "Our CI pipeline builds everything on Node 22."],
    ["Support usually answers within one business day.", "Support replies within four hours.", "Support usually answers within four hours."],
    ["Idle sessions are closed after half an hour.", "Sessions expire after 15 minutes.", "Idle sessions are closed after 15 minutes."],
    ["The release is planned for March.", "Version 2 ships in May.", "The release is planned for May."],
    ["The cache keeps up to 512 entries per tenant.", "The queue holds 2048 entries.", "The cache keeps up to 512 entries per tenant."],
    ["Write tools stay off unless an admin enables them.", "Write tools are disabled by default.", "Write tools stay off unless an admin enables them."],
  ] as const
).map(([card, now, expected], i) => ({ id: `d${i + 1}`, card, now, expected }));

/** Fixed before any run (2026-11-29). Run once. */
const HELD: Pair[] = (
  [
    ["Each client can hold at most five sessions at the same time.", "Each client may open at most 8 concurrent sessions.", "Each client can hold at most 8 sessions at the same time."],
    ["Backups are taken nightly and kept for a week.", "Backups run every night and are kept for 30 days.", "Backups are taken nightly and kept for 30 days."],
    ["API keys get rotated every thirty days by the platform team.", "API keys are rotated every 60 days by the platform team.", "API keys get rotated every 60 days by the platform team."],
    ["The standup happens at 9:30 on weekdays.", "The standup is at 10:00.", "The standup happens at 10:00 on weekdays."],
    ["Files bigger than 10 MB are rejected on upload.", "Uploads are limited to 25 MB.", "Files bigger than 25 MB are rejected on upload."],
    ["Workspaces live in IndexedDB on the user's device.", "Every workspace is stored in Firestore.", "Workspaces live in Firestore on the user's device."],
    ["The conference takes place in Berlin this year.", "The conference is held in Munich.", "The conference takes place in Munich this year."],
    ["Logs are deleted once they are 90 days old.", "Logs are kept for 30 days.", "Logs are deleted once they are 30 days old."],
    ["A refund is processed within five business days.", "Refunds take 3 business days.", "A refund is processed within 3 business days."],
    ["The team of four focuses on the editor first.", "Version 2 ships in March.", "The team of four focuses on the editor first."],
    ["Guests can view boards but cannot edit them.", "Images are compressed before they are stored.", "Guests can view boards but cannot edit them."],
    ["Exports never include API keys.", "Exports do not include keys.", "Exports never include API keys."],
  ] as const
).map(([card, now, expected], i) => ({ id: `h${i + 1}`, card, now, expected }));

const SET = process.env.CHANGE_SET === "held" ? "held" : process.env.CHANGE_SET === "dev" ? "dev" : null;
const OUT = join(process.cwd(), ".ai", "docs", "update-engine", "change-runs");
const MODELS = process.env.CHANGE_MODELS?.split(",").map((m) => m.trim()).filter(Boolean) ?? ["google/gemini-2.5-flash", CHAT_DECISION_MODEL, MAIN_MODEL];
const content = (text: string): RichContent => [{ id: "b1", type: "paragraph", props: {}, content: text }] as RichContent;

async function judge(model: string, pairs: readonly Pair[]) {
  const rows: (Pair & { got: string; edits: unknown })[] = [];
  const calls: number[] = [];
  for (let i = 0; i < pairs.length; i += CHANGE_BATCH) {
    const batch = pairs.slice(i, i + CHANGE_BATCH);
    const input: RelateChangeInput = { items: batch.map((p, k) => ({ id: `u${k + 1}`, card: p.card, now: p.now })) };
    const { systemPrompt, prompt } = relateChangeTask.buildPrompt({ input });
    let data: unknown = null;
    for (let attempt = 0; attempt < 2 && !data; attempt++) {
      const reply = await chat(model, prompt, systemPrompt);
      calls.push(reply.ms);
      try {
        data = parseJsonReply(reply.text);
      } catch {
        data = null;
      }
    }
    const answers = editsOf(data, input);
    batch.forEach((p, k) => {
      const edits = answers.get(`u${k + 1}`) ?? [];
      const card = { kind: "block" as const, content: content(p.card) };
      const patch = patchFor("t", card as never, edits);
      const after = patch ? applyClaimEdits(card.content, patch.edits) : null;
      rows.push({ ...p, edits, got: after?.ok ? (blockPlainText(after.content[0]!) ?? "") : p.card });
    });
  }
  const changes = rows.filter((r) => r.expected !== r.card);
  const stays = rows.filter((r) => r.expected === r.card);
  const summary = {
    placed: { right: changes.filter((r) => r.got === r.expected).length, left: changes.filter((r) => r.got === r.card).length, wrong: changes.filter((r) => r.got !== r.expected && r.got !== r.card).length, of: changes.length },
    untouched: { right: stays.filter((r) => r.got === r.card).length, wronglyEdited: stays.filter((r) => r.got !== r.card).length, of: stays.length },
    avgMs: Math.round(calls.reduce((s, c) => s + c, 0) / Math.max(1, calls.length)),
  };
  return { summary, wrong: rows.filter((r) => r.got !== r.expected), rows };
}

describe.skipIf(!aicredits || !SET)("#20 — relate_change on labelled pairs (paid, AICredits)", () => {
  for (const model of MODELS) {
    it(`${SET}: ${model}`, async () => {
      const r = await judge(model, SET === "held" ? HELD : DEV);
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, `${SET}-${model.replace(/\W+/g, "_")}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`), JSON.stringify(r, null, 1));
      expect(r.rows.length).toBeGreaterThan(0);
    }, 300_000);
  }
});
