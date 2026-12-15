# Performance re-audit, 2026-12-09: note creation, update and merge

Re-run of the 2026-11-22 audit ([performance-live-2026-11-22.md](./performance-live-2026-11-22.md)) after about 30
commits since then, from several sessions. Offline: code traced on today's tree, recorded live runs, and one free
measurement (a production build with every AI call answered instantly by a fake). **No paid calls.** Fixes are
recommended here and are **not built**.

## Short version

- **The app's own code is not the bottleneck.** In a production build, with instant AI:
  - new note: 0.1–0.3 s
  - update: 0.55 s, including one 0.36 s main-thread block
  - Accept: 0.1–0.2 s

  In the 2026-11-22 dev-server runs the same overhead was ~1 s (2.7 s for the first note), so most of it was the dev
  server.
- **Almost all the wait is model calls made one after another.** More of them run in series now than on 2026-11-22:
  - **Distil is the dev-build default** (since 3334742). Its card checks add a chain of calls per section.
  - **Updates and merges gained steps that run after the update, in series** (U8 takeaways, `relate_change`,
    `relate_offers`). **Merges now make 2–3 calls before any generation starts** (assign → match → repeats).
- **Model speed decides the rest.** Per call:
  - `gemini-2.5-flash` (now retired): ~2–3 s
  - `gemini-3.5-flash` placement step: 6.1 s median, 14.7 s p90
  - `gpt-oss-120b`: 9–27 s per section, 16–32 s per full retry, and 62 s for an 8-section note, with 9–11 s spent
    waiting for one of the 6 free slots
- **Two waste problems found:**
  - **Cancel never reaches the provider.** `/api/ai/run` ignores `req.signal`, so a cancelled call keeps running and is
    billed, for up to 180 s.
  - **Timed-out steps aren't aborted either.** The 20 s budgets use `Promise.race`, so the losing request keeps
    running.
- **The 2026-11-22 fixes are still uncommitted** (the outline skip for a one-part note, update parallelism, Accept
  deferral, the Copilot client pool, temp-folder cleanup). `update.ts` keeps being edited by other sessions; commit
  them before building on it.

## Measured (free, 2026-12-09)

Production build (`next build --webpack`) of today's tree, with dev feature flags. Every AI call is answered instantly
by a fake, so what remains is the app's own time. Scratch spec: `perfOverhead.local.spec.ts`.

| Step | Wall | Main-thread blocked | AI calls (fake) |
|---|---|---|---|
| New one-part note, first of the session | 281 ms | 52 ms | 1 |
| New one-part note, warm | 95 ms | 0 | 1 |
| New one-part note, distil | 276 ms | 109 ms | 2 |
| New multi-section note (`pricingAnswer.md`, 12 parts) | 198 ms | 0 | outline + 12 sections |
| Update: edit one section, remove one, add one | 554 ms | 362 ms | outline + 2 |
| Accept (new note / multi-section / update) | 85–199 ms | 0–92 ms | — |

**Not measured:** merge (the fake can't answer `assign_to_topics`) and large canvases (the growth steps didn't run).

## Recorded model timings (existing run logs)

| Source | Model | What it shows |
|---|---|---|
| performance-live-2026-11-22 | gemini-2.5-flash | outline 1.8 s, plan 3.2 s, analysis 2.3 s (median per call) |
| fidelity-runs/2026-11-23 cmg-verify (8 sections) | gpt-oss-120b | 62 s total; sections 9–27 s; **5 of 8 fully regenerated, 16–32 s each**; slot waits of 9–11 s |
| placement-runs 2026-12-08 (#20 router, 40 decisions) | gemini-3.5-flash | 6.1 s median, 14.7 s p90, 31 s max per decision |
| relateOffers.ts header note | various | `relate_offers` ~2.8 s per call on a fast model, ~30 s on gpt-oss-120b (past its 20 s budget) |

## Where the time goes today (from code)

**Model calls in a row** (typical / worst):

| Path | Prod (preserve) | Dev (distil default) |
|---|---|---|
| New one-part note | 1 / 3 | 2 (generate → check) / ~6 |
| New multi-section note | 3 (outline → generate → retry) / ~6 | 5–6 / ~11 |
| Update, edit one section | 1–2 (+ U8 takeaway) / 9 | same, distil only on distil canvases |
| Update, edit + remove + add | 2 / 11 | — |
| Merge a short paragraph | 3 (assign → match → generate) / 14–17 | — |

**Calls on the critical path that are new since 2026-11-22:**
- Distil card checks in dev: `check_card_meaning`, up to 4 a section (outlined.ts:519, 548, 619, 628).
- U8 `sectionTakeaway`, one section at a time (update.ts:910-915).
- `resolveUnclear` → `relate_change`, with a 20 s budget (ingest.ts:223).
- `relate_offers`, with a 20 s budget (ingest.ts:224, 231-232; merges too since U7).
- Merge `matchStatements`, with **no budget** (merge.ts:327).
- Merge `findCrossTopicRepeats`, with a 20 s budget (merge.ts:365).

**Not on these paths:** embeddings and semantic placement (`NEXT_PUBLIC_SEMANTIC_PLACEMENT` is unset), the router
placement step (Place content dialog only), and the automatic AI consistency check (the panel needs
`NEXT_PUBLIC_CONSISTENCY_PANEL=on`, which no env file sets).

## Bottlenecks, ranked

1. **Distil card checks** (dev default). One-part notes go from 1 to 2+ calls in a row, multi-section from 3 to 5–6.
   They also compete for the 6 slots. Distil runs were 10.2 s → 17.3 s when the check was turned on (2026-10-20).
2. **Analysis-check retry** in ~50% of sections. It is nearly always on the critical path of a multi-section note,
   and a full regeneration on a slow model costs 16–32 s.
3. **Steps after an update or merge, in series:** U8 takeaways one by one, then `unclear()`, then `elsewhere()`. Merge
   adds assign → match → repeats before generating. Up to 60 s of 20 s budgets on a slow model.
4. **Outline before every section** (multi-part): 1.8–4.5 s. It combined parts in only 1 of 241 recorded sections, so
   in practice it classifies kinds.
5. **`find_revisions` first and alone.** Its cue matches everyday phrasing ("instead", "rather than",
   "now is/are/has"), so ordinary text often pays an extra call. With a typed decision model it can take up to 3
   attempts.
6. **The 6-slot limit**, shared by section generation, pieces, retries and card checks (`outline_document` isn't
   limited). On slow models this means 9–11 s waits.
7. **Waste:**
   - The run route ignores `req.signal`.
   - Budget races don't abort the losing request.
   - Retries stack under HTTP 429: direct-path retry × runtime backoff of 2 s + 5 s, so up to ~6 requests and
     10–20 s before failing.
8. **Model choice and settings:**
   - No Visualize task sets a reasoning effort.
   - No decision model is configured by default, so outline, checks and relate steps all run on the main model.
   - A Copilot-subscription call is uncapped, at temperature 1, with the SDK's ~6.9 kB system prompt.
9. **Watch list (measured small, or not on the default path):**
   - the 0.36 s main-thread block in an update
   - the index `markAll` re-planning every workspace document after Accept (unmeasured on large workspaces)
   - the uncapped embedder `ready()` (semantic placement only)
   - the dev server's ~1 s per note plus first-call compiles

## Recommended fixes

**Phase 0, housekeeping.** Commit the 2026-11-22 fixes (validated: unit, golden, and a live before/after run) so
other sessions build on them.

**Phase 1: pure latency or waste, same output, offline-testable. Recommended first.**

| Fix | Where | Expected |
|---|---|---|
| Pass `req.signal` through `/api/ai/run`, as decide, judge and stream already do | run/route.ts:16 | Cancel stops billing; frees slots and rate limit |
| Abort the request when a 20 s budget expires (an AbortController per budget) | relateOffers.ts:120, crossTopicRepeats.ts:117, unclearChange.ts, impactMeaning.ts | No billed calls past their budget |
| Run `unclear()` and `elsewhere()` at the same time (they touch separate fields) | ingest.ts:223-224, 231-232 | Saves one model call per update/merge (~3 s fast, up to 20 s slow) |
| Run the U8 takeaway calls in parallel (`Promise.all`) | update.ts:910-915 | N−1 calls saved when N sections change |
| Merge: generate new-topic parts right after assign, while match and repeats run | merge.ts:313-395 | One or two calls saved per merge; check that composed text doesn't depend on match/repeats |
| Give `matchStatements` a budget like its siblings | merge.ts:327 | Bounds a merge on slow models |
| One retry layer under 429 that honours Retry-After | directChat.ts:305 + runtime.ts:141 | Failures in seconds, not 10–20 s |
| Generate changed sections that hold no revision candidate while `find_revisions` runs | update.ts:248 | One call saved on most updates |

**Phase 0 and Phase 1 status (2026-12-09, user-approved):**
- **Phase 0:** done. The 2026-11-22 fixes are committed as `61ebf59`, only those files (verified on a clean worktree
  at HEAD: tsc, unit 4,140, golden 385). Not pushed.
- **Phase 1, built (uncommitted):**
  - `/api/ai/run` passes `req.signal`.
  - `withinBudget` (`src/ai/budget.ts`) cancels a budgeted step's calls when its budget runs out (relate offers,
    cross-topic repeats, unclear change).
  - `matchStatements` has a 30 s budget (`MATCH_BUDGET_MS`); on time-out it matches by wording, as on failure.
  - `unclear()` and `elsewhere()` run at the same time (`Elsewhere` in ingest.ts, same output).
  - U8 takeaway calls run in parallel.
  - Tests for each except the unclear/elsewhere overlap, which is backed by the code argument and the existing ingest
    tests. Unit 4,192 passed; the only failures were timeouts under load, which pass when run alone.
- **Phase 1, not built: on closer reading these change output or need a larger redesign:**
  - **One 429 retry layer.** The runtime's 2 s / 5 s backoff is what lets a burst of sections succeed after a rate
    limit. Dropping a layer means more sections fall back to plain structure. The safe version needs a "caller retries"
    flag through five layers.
  - **Merge new topics right after assign.** The repeat check can drop statements from new-topic parts too, and it
    needs a restructure inside `updateFromNewContent`.
  - **Generate while `find_revisions` runs.** Needs a speculative split deep in `update.ts`, which another session is
    editing.

**Phase 2 status (2026-12-09; the user chose "make checks cheaper", "prefer the small patch call", and a live run up to $1):**
- **Built, committed `0adab4e`:**
  - **Limiter priority.** `check_card_meaning` is `lowPriority`: when every slot is taken, generations and retries go
    first.
  - **Outline alongside the revision check.** The create path starts the outline while `find_revisions` runs, and
    cancels it when a revision is found.
  - **Card check after the safety net.** A card the check called supported keeps that verdict when the net adds the
    source's own words. A new "From the source" card isn't asked. A card that wasn't supported is asked again, as
    before. (Keeping a stale "partly" verdict was tried and rejected: it left restored units in Needs review.) Data:
    in 21 runs on 2026-11-17 only 6 of 120 check calls were these re-checks, and the re-check after "Limit:" lines
    never ran.
  - **Patch-eligible sections stop at the small call.** A section only lacking its takeaway or analysis is no longer
    regenerated whole after a patch that didn't fix it; it is reported as shallow.
  - **`reasoningEffort: "low"`** for `outline_document` and `check_card_meaning` (`taskLimits.ts`, BYOK). A model
    that refuses the setting is learnt and sent none after (`directChat.ts`).
- **Probe (one call each, google/gemini-3.5-flash, prompts recorded 2026-11-17):** the model reasons heavily by default.

  | Task | Default | `low` |
  |---|---|---|
  | Outline | 13.0 s, 2,775 reasoning tokens | 6.4 s, 1,346 |
  | Section generation | 8.4 s, 1,884 | 5.4 s, 870 |
  | Card check | 7.3 s, 1,125 | 6.3 s, 671 |

  Cost per call is 35–45% lower with `low`.
- **Live before/after (distil, one run each; before = HEAD `d5150ee`, after = HEAD + Phase 2 only), fixture 7:**
  - total AI time 53.6 s → **37.6 s** (outline 16.3 → 9.1 s; slowest section 37.2 → 28.5 s, its 5.6 s re-check gone)
  - check calls 5 → 4
  - **G1 0% Needs review both** (0/10, 0/11)

  Fixture 8 after: 28.2 s, G1 0% (0/5). Its before run was refused: the OpenRouter **key's own $10 limit** was
  reached (HTTP 402).
- **Spend:** $0.53 of the approved $1 (probe $0.11, three runs $0.42).
- **Reasoning "low" for `generate_visual_plan`** (the probe: 8.4 → 5.4 s): set 2026-12-09 (the user's decision),
  committed `adb8f8e` and pushed. **Live check 2026-12-15 on AICredits** `google/gemini-3.5-flash` (the reply's model
  field: `gemini-3.5-flash`). Distil, fixture 7, one run each. Both sides are HEAD `9b3947e`; "before" has only that
  one setting removed.

  | | Before | After (`low`) |
  |---|---|---|
  | AI stage (analyze) | 39.5 s | **14.7 s** |
  | Section generation | 13.4 / 11.8 / 16.0 s | 4.3 / 4.1 / 3.6 s |
  | Full regenerations | 2 | 1 |
  | Calls (plan + check) | 5 + 5 | 4 + 4 |
  | G1 cards in Needs review | 10% (1/10) | **10% (1/10)** |
  | G3 / G4 | met / met | met / met |
  | Cards longer than their source | 8 | 5 |

  Quality held: G1 is under its 15% gate on both sides, with the same unit counts. The time gain is larger than the
  probe's; with one run each, part of it is retry luck and provider variance. AICredits spend ₹24 (ping ₹1.85,
  after ₹4.85, before ₹17.30), read from `/v1/credits` (`credits_inr`). Other sessions share that account, so a
  run's figure may include their calls.
- **Still open:**
  - Phase 1's deferred three.
  - The analysis-retry rate on today's model, which needs more runs than the key allowed.

**Phase 2: changes output or cost. Needs your decision and a quality check (golden replay; live where noted).**

| Fix | Trade-off |
|---|---|
| Card checks: check only the reply that is kept (skip check #1 when the rules already force a retry) and merge checks #3 and #4 into one | Saves 1–3 calls per section; the retry loses the check's findings as input |
| Or show cards first and fill in check verdicts in the background ("checking…") | Same output, more code; cards briefly show as unchecked |
| Revisit the dev-only distil default until the check chain is cheaper | Product decision (D1) |
| Prefer the analysis **patch** call over full regeneration, and strengthen the first prompt to cut the ~50% retry rate | Needs the retry rate re-measured |
| Run `outline_document` and the check/relate/assign steps on a fast decision model by default, when one is connected | Depends on the model; live A/B |
| Tighten the `find_revisions` cue | May miss a real revision |
| Prioritise generation over checks in the 6-slot limit, or raise it for direct BYOK | More parallel load on the provider |
| Set `reasoningEffort: "low"` on outline and checks if the current model thinks by default | Verify with one paid call first |

**Phase 3: perceived speed.** Show the document's own structure at once (the local plan takes ~20 ms) and replace
sections as their AI results arrive. Nothing is faster in total, but the canvas responds within a second.

## Measurement still needed (paid; ask first)

`gemini-2.5-flash` is retired. A before/after on its successor with `e2e/ai/latency.spec.ts` (add a distil step and a
merge step) would give today's real numbers and check Phase 1. Estimate: under $0.50, judging by the $0.17 run on
2026-11-22.
