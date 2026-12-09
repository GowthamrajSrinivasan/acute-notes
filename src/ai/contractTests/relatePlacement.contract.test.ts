/**
 * #20 Phase C, the paid measurement on the 5f locate set (`.ai/docs/update-engine/placement-relate-proposal-2026-11-29.md` §3 gate 2):
 * the descent (MiniLM-L6, default settings) ranks the cards; its top three go to `relate_placement` (the prompt exactly as the app
 * builds it), whose answer is the placement — or, when it isn't a placement of what was shown, the descent's own pick stands (as in
 * the app). Scored with the set's own scorer (`scoreCase`). Real calls through AICredits with the key in `.env.local`.
 *
 *   PLACE_SET=dev     npx vitest run --config vitest.contract.config.ts relatePlacement     (tuning)
 *   PLACE_SET=heldout npx vitest run --config vitest.contract.config.ts relatePlacement     (once per decision, on the final prompt; #21)
 *   PLACE_MODELS=a,b  overrides the models (default: gemini-2.5-flash — retired on AICredits 2026-12-08: name another)
 *   PLACE_REPLY_CACHE=<file outside the repo>  keeps each model reply as it arrives and reuses it: a run stopped part-way (a spending
 *     cap) resumes without paying twice, and the either-label report re-scores the same answers instead of asking again
 *
 * Needs the MiniLM-L6 weights cached (`node_modules/.cache/acute-embedding-models`). Held-out is checked against its sealed SHA-256
 * before it is read, scored with the author's key and — for the cases the blind labeller answered differently (#21, a reviewer's
 * decision still open) — also with either label accepted. Reports go to `.ai/docs/update-engine/placement-runs/`.
 */
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseJsonReply } from "@/ai/runtime";
import { LocalModelProvider } from "@/ai/router/localModelEmbedding";
import { adjudicationsSchema, descentPredictor, routerPredictor, evaluateLocate, formatLocate, itemsOf, locateSetSchema, rate, withAdjudications, type LocatePrediction, type LocatePredictor, type LocateSet } from "@/ai/router/locateEvaluation";
import { MAX_CARDS, placementOf, relatePlacementTask, type RelatePlacementInput } from "@/ai/router/relatePlacement";
import { aicredits, chat } from "./spikeUtil";

const DIR = join(process.cwd(), "evaluation", "update-engine", "locate");
const OUT = join(process.cwd(), ".ai", "docs", "update-engine", "placement-runs");
const CACHE = resolve("node_modules/.cache/acute-embedding-models");
const HELDOUT_SHA256 = "bf726cbe53c0a80c9a9555759978dd17b8fec2243b83c6a61b80ba8fd16cbebe";
const SPLIT = process.env.PLACE_SET === "heldout" ? "heldout" : process.env.PLACE_SET === "dev" ? "dev" : null;
const MODELS = process.env.PLACE_MODELS?.split(",").map((m) => m.trim()).filter(Boolean) ?? ["google/gemini-2.5-flash"];
/** Whose candidates the model reads: the descent's (the local model) or the router's (the web default, no model). */
const BASE = process.env.PLACE_BASE === "router" ? "router" : "descent";

const load = (file: string): LocateSet => locateSetSchema.parse(JSON.parse(readFileSync(join(DIR, file), "utf8")));
function loadSplit(split: "dev" | "heldout"): LocateSet {
  if (split === "dev") {
    const adj = join(DIR, "adjudications-dev.json");
    return existsSync(adj) ? withAdjudications(load("dev.json"), adjudicationsSchema.parse(JSON.parse(readFileSync(adj, "utf8")))) : load("dev.json");
  }
  const sha = createHash("sha256").update(readFileSync(join(DIR, "heldout.json"))).digest("hex");
  if (sha !== HELDOUT_SHA256) throw new Error("heldout.json is not the sealed file");
  return load("heldout.json");
}

/** #21's disputed cases: the blind labeller's answer (and alternative) also accepted where it differs from the author's. */
function eitherLabel(set: LocateSet): { set: LocateSet; disputed: string[] } {
  const blind = (JSON.parse(readFileSync(join(DIR, "labels-blind.json"), "utf8")) as { labels: Record<string, { card: string | null; section: string | null; action: string; item: number | null; column: string | null; alternative?: unknown }> }).labels;
  const disputed: string[] = [];
  const cases = set.cases.map((c) => {
    const b = blind[c.id];
    if (!b) return c;
    const same = b.action === c.expected.action && (b.card ?? null) === (c.expected.card ?? null) && (b.section ?? null) === (c.expected.section ?? null);
    if (same) return c;
    disputed.push(c.id);
    const alt = b.alternative && typeof b.alternative === "object" ? [b.alternative as typeof b] : [];
    return { ...c, acceptable: [...c.acceptable, ...[b, ...alt].map((x) => ({ card: x.card ?? null, section: x.section ?? null, action: x.action as (typeof c.expected)["action"], item: x.item ?? null, column: x.column ?? null }))] };
  });
  return { set: { ...set, cases }, disputed };
}

/** `PLACE_REPLY_CACHE` (see module doc): replies by model, prompt and attempt, one JSON line each. It holds the set's prompts: keep it outside the repo. */
const REPLY_CACHE = process.env.PLACE_REPLY_CACHE;
const replies = new Map<string, string>(
  REPLY_CACHE && existsSync(REPLY_CACHE)
    ? readFileSync(REPLY_CACHE, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          const r = JSON.parse(line) as { key: string; text: string };
          return [r.key, r.text] as const;
        })
    : [],
);
async function cachedChat(model: string, prompt: string, systemPrompt: string | undefined, attempt: number): Promise<{ text: string; ms: number }> {
  const key = createHash("sha256").update(JSON.stringify([model, systemPrompt, prompt, attempt])).digest("hex");
  const kept = replies.get(key);
  if (kept !== undefined) return { text: kept, ms: 0 };
  const reply = await chat(model, prompt, systemPrompt);
  if (REPLY_CACHE) {
    replies.set(key, reply.text);
    appendFileSync(REPLY_CACHE, `${JSON.stringify({ key, text: reply.text })}\n`);
  }
  return reply;
}

/** The descent's top cards, asked of the model (see module doc). */
function relatePredictor(model: string, base: LocatePredictor, log: unknown[], keepNowhere = true): LocatePredictor {
  return async (c, w) => {
    const p = await base(c, w);
    // "Belongs nowhere" is the descent's to say (6/6 on dev): the model, shown three cards, tends to file it somewhere. The router's
    // "nothing close" is no such signal (it is lexical): on that path the model is always asked, as the app does (`routeByAI.ts`).
    if (keepNowhere && p.action === "new_section") return p;
    const top = p.ranked.slice(0, MAX_CARDS).filter((id) => w.cards.has(id));
    if (!top.length) return p;
    const sectionRef = new Map(w.canvas.sections.map((s, i) => [s.id, `s${i + 1}`] as const));
    const input: RelatePlacementInput = {
      content: c.text.slice(0, 4_000),
      sections: w.canvas.sections.map((s) => ({ ref: sectionRef.get(s.id)!, name: s.name })),
      cards: top.map((id, k) => {
        const { card, section } = w.cards.get(id)!;
        return { ref: `c${k + 1}`, section: sectionRef.get(section)!, kind: card.kind, ...(card.kind === "table" ? { header: card.header } : {}), items: itemsOf(card).slice(0, 60) };
      }),
    };
    const { systemPrompt, prompt } = relatePlacementTask.buildPrompt({ input });
    let data: unknown = null;
    let ms = 0;
    for (let attempt = 0; attempt < 2 && !data; attempt++) {
      const reply = await cachedChat(model, prompt, systemPrompt, attempt);
      ms += reply.ms;
      try {
        data = parseJsonReply(reply.text);
      } catch {
        data = null;
      }
    }
    const answer = placementOf(data, input);
    log.push({ id: c.id, ms, answer, raw: data });
    if (!answer) return p;
    const cardId = answer.card ? top[Number(answer.card.slice(1)) - 1]! : null;
    const sectionId = answer.section ? w.canvas.sections[Number(answer.section.slice(1)) - 1]!.id : null;
    const out: LocatePrediction = { action: answer.action, card: cardId, section: cardId ? w.cards.get(cardId)!.section : sectionId, item: answer.item, column: answer.column, near: null, ranked: p.ranked, why: `AI: ${answer.evidence}` };
    return out;
  };
}

const summary = (scores: Awaited<ReturnType<typeof evaluateLocate>>) => Object.fromEntries((["placed", "found3", "card", "actionRight", "item", "nowhere", "duplicate", "trapped"] as const).map((m) => [m, rate(scores, m)]));

describe.skipIf(!aicredits || !SPLIT || (BASE === "descent" && !existsSync(join(CACHE, "Xenova", "all-MiniLM-L6-v2"))))("#20 C — relate_placement on 5f (paid, AICredits)", () => {
  it(`${SPLIT}: the ${BASE} alone, then with each model`, async () => {
    const set = loadSplit(SPLIT!);
    let ranker: LocatePredictor = routerPredictor;
    if (BASE === "descent") {
      const model = new LocalModelProvider("minilm-l6", { cacheDir: CACHE });
      expect((await model.ready()).state).toBe("ready");
      ranker = descentPredictor(model, {}, new Map());
    }
    const keepNowhere = BASE === "descent";
    const either = SPLIT === "heldout" ? eitherLabel(set) : null;
    mkdirSync(OUT, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const base = await evaluateLocate(set, ranker);
    const results: Record<string, unknown> = { split: SPLIT, base: BASE, cases: set.cases.length, descent: summary(base), ...(either ? { disputed: either.disputed, descentEither: summary(await evaluateLocate(either.set, ranker)) } : {}) };
    let report = formatLocate(`${BASE === "descent" ? "descent alone (MiniLM-L6, defaults)" : "router alone (Stage 2, the web default)"} — ${SPLIT}`, base);
    for (const m of MODELS) {
      const log: unknown[] = [];
      const scores = await evaluateLocate(set, relatePredictor(m, ranker, log, keepNowhere));
      results[m] = summary(scores);
      if (either) results[`${m} (either label)`] = summary(await evaluateLocate(either.set, relatePredictor(m, ranker, [], keepNowhere)));
      report += `\n\n${formatLocate(`${BASE} top ${MAX_CARDS} + ${m} — ${SPLIT}`, scores)}`;
      writeFileSync(join(OUT, `${SPLIT}-${BASE}-${m.replace(/\W+/g, "_")}-${stamp}.log.json`), JSON.stringify(log, null, 1));
    }
    writeFileSync(join(OUT, `${SPLIT}-${BASE}-${stamp}.json`), JSON.stringify(results, null, 1));
    writeFileSync(join(OUT, `${SPLIT}-${BASE}-${stamp}.md`), `# relate_placement on 5f ${SPLIT}, ${BASE} (${new Date().toISOString().slice(0, 10)})\n\n${report}\n`);
    console.info(`[#20 C ${SPLIT} ${BASE}] ${JSON.stringify(results)}`);
  }, 1_800_000);
});
