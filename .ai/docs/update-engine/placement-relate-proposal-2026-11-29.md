# #20 Phase C: an AI step for "Place content" — proposal

**Date:** 2026-11-29 · **For:** the product owner, and engineers working on the router and placement ·
**Status:** approved to build and measure with paid runs (product owner, 2026-11-29: "…and then address other two as well").
Decisions marked *provisional* are mine, made so the work isn't blocked, and can be changed.
**Plan item:** #20, 5e's placement part ([plan](../intelligent-update-engine-plan.md) §13.6, §13.13, §13.14); evaluation set
5f (`evaluation/update-engine/locate/`).

---

## 1. The problem, measured

"Place content" (the dialog's "Find a place") must say where new information goes and what edit it is. The edit is one of:
replace an item, add after an item, append, a table row, a table cell, "already there" (a duplicate), a new card in a section,
or a new section.

On the 5f **dev** set (60 cases), the descent with the local model at its default settings (`descent-dev.md`) does this:

| Measure | Result |
|---|---|
| **Placed** (card, action and item all right) | 13/60 (22%) |
| Right card in its top three | 39/47 (83%) |
| Right action | 19/60 (32%) |
| Duplicates recognised | 0/7 |
| "Belongs nowhere" | 1/6 |

The web default, the Stage 2 router, places 13%. The plan's analysis (§13.13–§13.14) is that **the card is usually among the
top three; the action is the bottleneck, and only a judgment that reads the content can choose it.** The upper bound with a
perfect judgment over the top three is 81%. Today the model is asked only through "Ask AI to decide" (`route_content`), only
when the router can't decide, and it picks cards, never the edit.

## 2. What is proposed

**One small call, `relate_placement`:** the new content plus the descent's top three candidate cards. Each card is shown with
its section, its kind, and its items numbered: list items, sentences, or table rows with their header. The section names are
listed too.

The model answers with these fields:
- `card`: a candidate, or `none`;
- `action`: one of the eight edits;
- `item`: the item number, where the action needs one;
- `column`: for a cell;
- `section`: for a new card;
- `evidence`: a short quote from the card that decides it.

It never edits content. The app plans the edit from that answer (`placeContent`), as it does today from the router's.

**In the app** (provisional, and only if the gate passes): "Ask AI to decide" uses it in place of `route_content`.
- The button is shown whenever AI is on, not only when the router can't decide.
- The model's card and edit are preselected, never applied. The user still clicks "Place".
- It is never automatic, because the call takes seconds and the user opens it.

## 3. How it is checked (gates)

1. **Offline:** the prompt and the parser with a mock model. An answer naming a card or item that wasn't shown is read as
   "no answer", and the router's own pick stands.
2. **Paid measurement on 5f** (contract test, AICredits, `google/gemini-2.5-flash`; flash-lite and gpt-oss-120b for
   comparison). The predictor is the descent (MiniLM-L6, default settings), its top three, then the model.
   - The prompt is tuned on **dev** only.
   - **Held-out** (40 cases, sealed by SHA-256 `bf726cbe…`) is scored **once** on the final prompt, together with the
     descent alone on the same split. That is the first time held-out is scored. The use is recorded, as #21 asks.
   - **#21's open label differences** (a separate reviewer's decision): held-out is scored with the author's key. The
     disputed cases are also reported as right when they match either label (provisional, recorded).
     *Transparency:* while preparing this, one search printed the two-line summary of held-out cases H027 and H040 from
     `label-comparison.md`. Nothing is tuned on held-out.
   - **Gate, on held-out, for `gemini-2.5-flash`:** **placed at least 15 points above the descent alone**, and **no more
     "trapped" cases** (a wrong card that shares words with the note).
3. **In the app**, if gate 2 passes: one paid run of "Ask AI to decide" on a canvas from the dev set. The model's card and
   edit are preselected, and placing them writes the expected edit.

If gate 2 fails, nothing in the app changes, and the numbers are reported.

## 4. Cost and latency

One call per press of "Ask AI to decide", of about 1.5–3k tokens, depending on the three cards. A few seconds with
`gemini-2.5-flash`. The measurement is about 100 calls for dev and held-out per model, a few cents.

## 5. Provisional decisions

| # | Decision | Why |
|---|---|---|
| DC-1 | Candidates are the descent's top three cards | 83% of right cards are there (dev). More cards cost more and confuse. |
| DC-2 | User-pressed only ("Ask AI to decide"), preselects, never applies | Same as today's step; it takes seconds. |
| DC-3 | Replaces `route_content` only if gate 2 passes | `route_content` picks cards only. The new step picks the edit too. |
| DC-4 | #21's disputed held-out cases are reported both ways | The reviewer's decision is still open, and nothing is relabelled here. |
| DC-5 | The web default (no local model) uses the router's candidates | The descent needs the local model. Measured only with the descent here (the set's tooling). |

---

## 6. Results so far (2026-11-29)

**Built:**
- `src/ai/router/relatePlacement.ts`: the task, the prompt, and the answer check (`placementOf`).
- `relatePlacement.test.ts`: gate 1 passed. An answer naming anything not shown is no answer.
- `src/ai/contractTests/relatePlacement.contract.test.ts`: the measurement. Each run's report and answers are in
  `.ai/docs/update-engine/placement-runs/`.

**Tuned on dev:**
- **First run:** `gemini-2.5-flash` raised "placed" from 19 to 27 of 60, but it lost "belongs nowhere" (6/6 → 1/6). It
  answered `new_block` where no section fits. It also never found a duplicate (0/7): it picked the right card, usually the
  right item, and called the rewording a `replace_item`.
- **Changes:**
  - The prompt now defines `duplicate` before `replace_item` ("a rewording of an item is a duplicate, not a replacement").
  - It ties `new_block` and `new_section` to the sections' subjects.
  - Where the descent itself says "belongs nowhere", that stands, and the model is not asked (DC-6, provisional; the descent
    is 6/6 on dev).

**Dev, final prompt** (60 cases; the descent is today's code at default settings):

| | Placed | Into card | Action | Item | Nowhere | Duplicate | Trapped ↓ |
|---|---|---|---|---|---|---|---|
| Descent alone | 19 (32%) | 24/47 | 23 | 10/18 | 6/6 | 0/7 | 10/20 |
| Descent top 3 + `gemini-2.5-flash` | **35 (58%)** | 31/47 | 40 | 25/25 | 6/6 | 4/7 | 6/20 |
| Descent top 3 + `gemini-2.5-flash-lite` (first prompt) | 12 (20%) | 34/47 | 16 | 21/26 | 0/6 | 0/7 | 10/20 |

That is **+26 points placed on dev**, with fewer traps (6/20, against 10/20). Each call takes about 2–3 s. Dev was tuned on,
so this is an upper estimate.

**Gate 2 (held-out) has not been run.** Scoring the sealed held-out split was stopped by the session's safety check (auto
mode). Its scoring is a recorded decision (#21), so it waits for the owner. Nothing was read from held-out. Running it is
one command:

```
PLACE_SET=heldout PLACE_MODELS=google/gemini-2.5-flash npx vitest run --config vitest.contract.config.ts relatePlacement
```

It takes about 40 calls, a few cents. It checks the file's SHA-256 first, then scores the descent alone and the descent with
the model, with the author's key and with either label on #21's disputed cases.

**Gate 2: the held-out score** (the owner approved it on 2026-11-29). This was the first and only scoring so far. It is recorded
on #21, and the results are in `placement-runs/heldout-2026-11-29T17-59-52-280Z.*`. The SHA-256 was checked first. Same
prompt and the same "belongs nowhere" rule as dev, 40 cases:

| | Placed | Into card | Action | Item | Nowhere | Duplicate | Trapped ↓ |
|---|---|---|---|---|---|---|---|
| Descent alone | 8 (20%) | 14/32 | 10 | 8/11 | 2/3 | 0/5 | 5/13 |
| Descent top 3 + `gemini-2.5-flash` | **21 (52.5%)** | 25/32 | 21 | 17/19 | 3/3 | 3/5 | **1/13** |

The blind labeller answered 5 cases differently (H019, H020, H027, H038, H040). Accepting either label on those gives 9/40 for
the descent alone and 21/40 with the model. **Gate 2 passes:** +32.5 points placed against a bar of +15, and fewer traps
(1/13, against 5/13).

**Gate 3: in the app, passed.**

*Wiring:*
- `semanticFind` takes an optional `ai` runtime. `placeByAI` (`relatePlacement.ts`) turns the model's answer into a descent
  placement: its card first, with its edit as that card's option. `semanticRoute` then makes the dialog's candidates from it,
  exactly as it does from the descent's own.
- The model's card is recorded as the AI's pick, so the dialog preselects it (never an escalated update, as before).
- "Ask AI to decide" shows whenever the local model placed something (not only on "can't decide"), with AI mode on. It is
  never automatic.
- The router path (no local model, the web default) keeps `route_content` (DC-5), because it wasn't measured here.
- `relatePlacement.test.ts` covers `placeByAI`: a cell edit, a new card in a section, a duplicate, "nowhere" not asked, and a
  failure or unreadable answer leaving the descent's answer.

*Paid run:* `e2e/ai/relatePlacement.spec.ts`, a flags-on worktree server of `cee6f2c` plus the wiring, AICredits, decision
model `gemini-2.5-flash`. **3/3 passed.**
- "The Worker timeout is now 60 s.": the AI answered `cell`, row 1, column Timeout (669 tokens in). Proposing changed that
  cell only, and no card was added.
- "Every month the platform team rotates the API keys.": the descent alone offered "Update the card (supersedes)", which would
  have replaced the user's sentence with the rewording. The AI answered `duplicate`. The dialog showed "Already says this —
  nothing to add", and proposing gave "Nothing to add: the notes already say this." The canvas was unchanged.
