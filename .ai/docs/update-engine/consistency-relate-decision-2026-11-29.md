# #20 Phase D / #23 (Q4): does the consistency check move into the relate call? — decision

**Date:** 2026-11-29 · **For:** the product owner, and engineers working on the update engine ·
**Status:** a provisional answer, made so the item isn't left open. It can be changed.
**Plan items:** #20 (5e: "it would replace `route_content`, the UNCLEAR refinement and `judge_consistency`", plan §13.6),
#23 (§13.8 Q4: "does AI consistency checking move into the relate call, get a limited live test as it is, or stay off with
the rules-only panel").

---

## Answer: not now

The consistency check stays as it is: the frozen judge, off by default together with its panel. It is not folded into a
relate call. The question is reopened only if the panel comes back, and then by the measurement in section 3, not by
building first.

## 1. Why (facts, with where they are)

- **Nothing runs today.**
  - The panel and its chip are off by default (product owner, 2026-11-22, plan §17.5; `NEXT_PUBLIC_CONSISTENCY_PANEL` is in
    no env file).
  - The post-commit rules check and the AI check live inside the panel's view, so with the panel off neither runs
    (`ConsistencyPanel.tsx`).
  - The AI check's own switches are off in `.env.development` and `.env.production`; only a pilot machine's git-ignored file
    turns them on.
  - Moving the check into a relate call would change nothing a user sees.
- **The judge is frozen, and its measurements depend on that.**
  - `judge.ts`, `judgeCall.ts`, `judgeLedger.ts`, `judgeReply.ts` and `candidates.ts` are pinned by
    `consistency/reliability/FREEZE.json` and `guard-smoke/FREEZE.json`, whose tests check live code.
  - The accepted result (unseen5: recall 90%, strict recall 77.5%, precision 31/31; accepted §16.5) is a result for that
    frozen configuration. A relate call would be a new configuration needing new evidence, and plan §13.7 already says the
    unseen sets are never reused for it.
- **The relate calls built so far answer different questions.** Phase A asks "is this the same fact?", B "does it repeat?",
  C "where does it go?". They share a pattern, not a prompt: one small call on the decision model, a guard, and fail-open.
  The consistency judge asks "do these two statements contradict?", over a candidate pairing step with its own failure modes
  (§12.22: 9 of 13 losses came from failed calls).
- **What the measurements did show, and it bears on this check:**
  - The decision model matters more than the prompt: `gemini-2.5-flash` passed Phases A and B, and `gemini-2.5-flash-lite`
    failed both.
  - The consistency judge has only ever been measured on `gpt-oss-120b` (about 15 s a call, §12.22).
  - So if the panel comes back, the first question is which model judges, not where the code lives.

## 2. What changes now

- **Nothing in the code.** #23 is answered provisionally: "not now".
- **#20** stays open only for what is left of 5e:
  - placement (Phase C: built and measured on dev; the held-out score waits for the owner, see its proposal);
  - the UNCLEAR refinement, which has no task today (`intent.ts` only anticipates one).

## 3. If the panel comes back: the measurement to run first

On the consistency **dev** pairs (never the unseen sets, which are frozen evidence), compare two things:
- the frozen judge as it is;
- a relate-style contradiction prompt on `google/gemini-2.5-flash`, in a new file, with no frozen file touched.

Compare recall, strict recall, precision and seconds per call. Only if the relate-style call is at least as good on precision,
and no worse on strict recall, write a proposal to move the check, with a fresh held-out set as in Phases A–C. This needs the
owner's go-ahead for a paid run.
