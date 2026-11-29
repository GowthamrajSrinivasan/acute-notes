/**
 * #20 Phase A, the paid pair measurement (`.ai/docs/update-engine/relate-offers-proposal-2026-11-29.md` §4 gate 2): the
 * `relate_offers` prompt, exactly as the app builds it, on labelled pairs — a changed fact (before → after) and another card's
 * sentence that shares its words, and whether the same change applies. Real calls through AICredits with the key in `.env.local`,
 * for the decision model (`google/gemini-2.5-flash-lite`) and the main model (`openai/gpt-oss-120b`), in batches of 10 as the app.
 *
 *   RELATE_SET=dev  npx vitest run --config vitest.contract.config.ts relateOffers     (tuning: the prompt may change after this)
 *   RELATE_SET=held npx vitest run --config vitest.contract.config.ts relateOffers     (once, on the final prompt)
 *
 * Writes each run's answers to `.ai/docs/update-engine/relate-runs/`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseJsonReply } from "@/ai/runtime";
import { RELATE_BATCH, relateOffersTask, relationsOf, type RelateInput } from "@/ai/reconcile/relateOffers";
import { aicredits, chat, CHAT_DECISION_MODEL, MAIN_MODEL } from "./spikeUtil";

type Pair = { id: string; before: string; after: string; sentence: string; same: boolean; kind?: string };

/** A changed value for a claim: its first number (a word or digits) replaced, as an update would. */
function changed(claim: string): string {
  const words: Record<string, string> = { five: "three", three: "four", six: "eight", ten: "twelve" };
  const w = /\b(five|three|six|ten)\b/i.exec(claim);
  const d = /\b(\d+)(am|pm)?\b/.exec(claim);
  if (w && (!d || w.index < d.index)) return claim.slice(0, w.index) + words[w[1]!.toLowerCase()]! + claim.slice(w.index + w[1]!.length);
  if (d) return claim.slice(0, d.index) + String(d[2] ? Number(d[1]) + 1 : Number(d[1]) * 2) + (d[2] ?? "") + claim.slice(d.index + d[0].length);
  throw new Error(`no number in "${claim}"`);
}

/** #14's DEV and TEST pairs (`impactMeaning.model.test.ts`), each claim changed: for tuning only. */
const DEV_SOURCE: readonly (readonly [string, string, boolean])[] = [
  ["Retries happen five times before the job fails.", "Our worker retries five times on failure.", true],
  ["Retries happen five times before the job fails.", "The job is retried five times before it is marked failed.", true],
  ["Retries happen five times before the job fails.", "Failed jobs get five retries.", true],
  ["The API rate limit is 100 requests per minute.", "Clients may send 100 requests per minute.", true],
  ["The API rate limit is 100 requests per minute.", "Rate limiting caps each key at 100 requests a minute.", true],
  ["Sessions expire after 30 minutes of inactivity.", "An idle session is closed after 30 minutes.", true],
  ["Sessions expire after 30 minutes of inactivity.", "Sessions time out after 30 minutes without activity.", true],
  ["The team meets every Tuesday at 10am.", "Our weekly team meeting is on Tuesday at 10am.", true],
  ["Backups are kept for 14 days.", "We retain backup snapshots for 14 days.", true],
  ["The free plan includes 3 projects.", "Free accounts can create 3 projects.", true],
  ["The cache holds 512 entries.", "Our cache is limited to 512 entries.", true],
  ["Water boils at 100 degrees at sea level.", "At sea level, water boils at 100 degrees.", true],
  ["Timeouts happen five times a day.", "Our worker retries five times on failure.", false],
  ["Retries happen five times before the job fails.", "Deploys happen five times a week.", false],
  ["The API rate limit is 100 requests per minute.", "The dashboard shows 100 requests per page.", false],
  ["Sessions expire after 30 minutes of inactivity.", "Reports are emailed after 30 minutes of processing.", false],
  ["The team meets every Tuesday at 10am.", "Releases ship every Tuesday at 10am.", false],
  ["Backups are kept for 14 days.", "Logs are kept for 14 days.", false],
  ["The free plan includes 3 projects.", "The pro plan includes 3 seats.", false],
  ["The cache holds 512 entries.", "The queue holds 512 entries.", false],
  ["Water boils at 100 degrees at sea level.", "The oven heats to 100 degrees at most.", false],
  ["Retries happen five times before the job fails.", "Timeouts happen five times before the job fails.", false],
  ["The build takes 12 minutes on CI.", "CI builds finish in about 12 minutes.", true],
  ["Invoices are due within 30 days.", "Customers have 30 days to pay an invoice.", true],
  ["The battery lasts 10 hours.", "On a full charge the battery runs for 10 hours.", true],
  ["Passwords must be at least 8 characters.", "A password needs 8 or more characters.", true],
  ["The office opens at 9am on weekdays.", "On weekdays we open the office at 9am.", true],
  ["The model was trained on 2 million images.", "Training used a dataset of 2 million images.", true],
  ["Refunds are processed within 5 business days.", "It takes 5 business days to process a refund.", true],
  ["The bridge is 300 metres long.", "The bridge spans 300 metres.", true],
  ["Each worker uses 4 GB of memory.", "A single worker needs 4 GB of RAM.", true],
  ["The build takes 12 minutes on CI.", "The deploy takes 12 minutes on staging.", false],
  ["Invoices are due within 30 days.", "Returns are accepted within 30 days.", false],
  ["The battery lasts 10 hours.", "The flight lasts 10 hours.", false],
  ["Passwords must be at least 8 characters.", "Usernames must be at least 8 characters.", false],
  ["The office opens at 9am on weekdays.", "The gym closes at 9am on weekdays.", false],
  ["The model was trained on 2 million images.", "The website gets 2 million visits.", false],
  ["Refunds are processed within 5 business days.", "Orders ship within 5 business days.", false],
  ["Our headquarters is in 3 buildings.", "The campus has 3 cafeterias.", false],
  ["Each worker uses 4 GB of memory.", "Each worker writes 4 GB of logs a day.", false],
  ["The bridge is 300 metres long.", "The tower is 300 metres tall.", false],
  ["The team has six engineers.", "The building has six floors.", false],
];
const DEV: Pair[] = DEV_SOURCE.map(([before, sentence, same], i) => ({ id: `d${i + 1}`, before, after: changed(before), sentence, same }));

/** The proposal's HELD set (its appendix), fixed before any run. Run once, on the final prompt. */
const HELD: Pair[] = [
  ["Retries happen five times.", "Retries happen three times.", "Our worker retries five times before giving up.", true],
  ["The trial lasts 14 days.", "The trial lasts 30 days.", "New users get a 14-day free trial.", true],
  ["Logs are kept for 90 days.", "Logs are kept for 30 days.", "We delete log files after 90 days.", true],
  ["The API returns 50 items per page.", "The API returns 100 items per page.", "Each page of API results holds 50 items.", true],
  ["Uploads are limited to 10 MB.", "Uploads are limited to 25 MB.", "Files over 10 MB can't be uploaded.", true],
  ["The standup is at 9:30.", "The standup is at 10:00.", "We meet for standup every day at 9:30.", true],
  ["Sessions expire after 30 minutes.", "Sessions expire after 15 minutes.", "An idle session is closed after 30 minutes.", true],
  ["The team has six engineers.", "The team has eight engineers.", "Six engineers work on the platform team.", true],
  ["Builds run on Node 20.", "Builds run on Node 22.", "Our CI uses Node 20 for every build.", true],
  ["Support replies within 24 hours.", "Support replies within 8 hours.", "Customers hear back from support within 24 hours.", true],
  ["The cache holds 512 entries.", "The cache holds 1024 entries.", "Our cache is capped at 512 entries.", true],
  ["Refunds take 5 business days.", "Refunds take 3 business days.", "A refund is processed within 5 business days.", true],
  ["Retries happen five times.", "Retries happen three times.", "Timeouts happen five times before an alert.", false, "subject"],
  ["Logs are kept for 90 days.", "Logs are kept for 30 days.", "Backups are kept for 90 days.", false, "subject"],
  ["The trial lasts 14 days.", "The trial lasts 30 days.", "The refund window lasts 14 days.", false, "subject"],
  ["Uploads are limited to 10 MB.", "Uploads are limited to 25 MB.", "Attachments in email are limited to 10 MB.", false, "subject"],
  ["The API returns 50 items per page.", "The API returns 100 items per page.", "The admin page lists 50 users per page.", false, "subject"],
  ["The team has six engineers.", "The team has eight engineers.", "The design team has six designers.", false, "subject"],
  ["Builds run on Node 20.", "Builds run on Node 22.", "The docs site runs on Node 20.", false, "subject"],
  ["Sessions expire after 30 minutes.", "Sessions expire after 15 minutes.", "Password reset links expire after 30 minutes.", false, "subject"],
  ["The cache holds 512 entries.", "The cache holds 1024 entries.", "The cache evicts 512 entries per minute at peak.", false, "attribute"],
  ["Support replies within 24 hours.", "Support replies within 8 hours.", "Support closes a ticket after 24 hours without a reply.", false, "attribute"],
  ["Refunds take 5 business days.", "Refunds take 3 business days.", "Refunds are allowed within 5 business days of delivery.", false, "attribute"],
  ["The standup is at 9:30.", "The standup is at 10:00.", "The standup lasts until 9:30 at the latest.", false, "attribute"],
].map(([before, after, sentence, same, kind], i) => ({ id: `h${i + 1}`, before: before as string, after: after as string, sentence: sentence as string, same: same as boolean, ...(kind ? { kind: kind as string } : {}) }));

const SET = process.env.RELATE_SET === "held" ? "held" : process.env.RELATE_SET === "dev" ? "dev" : null;
const OUT = join(process.cwd(), ".ai", "docs", "update-engine", "relate-runs");

/** One model's answers on `pairs`, batched as the app sends them (ids renumbered o1… per batch, as `checkByRelate` does). */
async function judge(model: string, pairs: readonly Pair[]) {
  const answers = new Map<string, { relation: string; subject: string }>();
  const calls: { ms: number; tokens: number }[] = [];
  for (let i = 0; i < pairs.length; i += RELATE_BATCH) {
    const batch = pairs.slice(i, i + RELATE_BATCH);
    const input: RelateInput = { items: batch.map((p, k) => ({ id: `o${k + 1}`, before: p.before, after: p.after, sentence: p.sentence })) };
    const { systemPrompt, prompt } = relateOffersTask.buildPrompt({ input });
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
    const got = relationsOf(data, input);
    batch.forEach((p, k) => answers.set(p.id, got.get(`o${k + 1}`) ?? { relation: "unsure", subject: "(no answer)" }));
  }
  const rows = pairs.map((p) => ({ ...p, ...answers.get(p.id)! }));
  const count = (same: boolean, relation: string) => rows.filter((r) => r.same === same && r.relation === relation).length;
  const summary = {
    same: { kept: rows.filter((r) => r.same && r.relation !== "different").length, dropped: count(true, "different"), of: rows.filter((r) => r.same).length },
    different: { dropped: count(false, "different"), kept: rows.filter((r) => !r.same && r.relation !== "different").length, of: rows.filter((r) => !r.same).length },
    unsure: rows.filter((r) => r.relation === "unsure").length,
    calls: calls.length,
    avgMs: Math.round(calls.reduce((s, c) => s + c.ms, 0) / Math.max(1, calls.length)),
    tokens: calls.reduce((s, c) => s + c.tokens, 0),
  };
  return { summary, wrong: rows.filter((r) => (r.relation === "different") === r.same).map((r) => ({ id: r.id, before: r.before, sentence: r.sentence, same: r.same, relation: r.relation, subject: r.subject })), rows };
}

describe.skipIf(!aicredits || !SET)("#20 — relate_offers on labelled pairs (paid, AICredits)", () => {
  // RELATE_MODELS=a,b measures other models on the same, final prompt (no tuning after HELD).
  const models = process.env.RELATE_MODELS?.split(",").map((m) => m.trim()).filter(Boolean) ?? [CHAT_DECISION_MODEL, MAIN_MODEL];
  for (const model of models) {
    it(`${SET}: ${model}`, async () => {
      const pairs = SET === "held" ? HELD : DEV;
      const r = await judge(model, pairs);
      mkdirSync(OUT, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      writeFileSync(join(OUT, `${SET}-${model.replace(/\W+/g, "_")}-${stamp}.json`), JSON.stringify(r, null, 1));
      console.info(`[#20 ${SET}] ${model}: ${JSON.stringify(r.summary)}`);
      for (const w of r.wrong) console.info(`[#20 ${SET}] ${model} wrong: ${w.id} same=${w.same} → ${w.relation} (${w.subject}) | “${w.before}” vs “${w.sentence}”`);
      expect(r.summary.same.of + r.summary.different.of).toBe(pairs.length);
    }, 300_000);
  }
});
