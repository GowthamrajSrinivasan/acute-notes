# #20 — the "unclear change" step, U9, and placement on the web path (2026-11-30)

Plan §19.13. Three items left open after #20 Phases A–D:
- the "unclear change" step (5e's UNCLEAR refinement), which didn't exist;
- U9: a changed fact on a card the model reworded was never offered elsewhere;
- placement with "Ask AI to decide" on the web default (no local model), which kept the older `route_content` step and was not
  measured.

The owner asked that the local and web versions behave the same.

## 1. The "unclear change" step (`src/ai/reconcile/unclearChange.ts`)

**The problem.** With distil notes the model words a card its own way: "The gateway retries requests exactly five times." The
source then changes "Retries happen five times." to "three times". The wording rules can't see which words changed: too
little of the card's claim is kept. So the update escalates it to "needs your input". "Apply update" there swapped the
card's whole wording for the source's sentence.

**The step.** One small call, `relate_change`, on the decision model first:
- It reads each such card sentence and what the source now says, in batches of 10, within 20 s, and fails open.
- It answers the smallest edit to the card's own words: the exact words to replace, copied from the card, and what replaces
  them. Or it answers no edit.

**The guard (deterministic).** An edit is kept only when:
- every phrase it replaces is found exactly once in the card, as whole words;
- no phrase is more than 6 words;
- all the phrases together are at most half of the card's words.

So it is never a rewrite. Anything else leaves the escalation as it was.

**The decision stays the user's.** The escalation is kept. Its proposed version becomes the card with the small edit, so
the card keeps its own wording, and the row says "AI suggests a small edit in the card's own words: “five” → “three”". It is
never applied by "Accept all". A contradiction (CONTRADICTS) is never touched. The step runs only for notes made with AI,
and only when an update or merge has an UNCLEAR escalation.

### Measured (paid, AICredits; scored after the guard, as the app applies it)

DEV is 8 pairs, used for tuning. HELD is 12 pairs, fixed before any run (2026-11-29) and run once. A pair is right when the
card reads exactly the expected sentence afterwards. The costly error is a wrong edit.

| model | DEV (final prompt): changed right · untouched right | HELD: right · left · **wrong** of 9 · untouched right of 3 | per call |
|---|---|---|---|
| `gemini-2.5-flash` | 5/6 · 2/2 | 6 · 2 · **1** · 3/3 | 2.9 s |
| `gemini-2.5-flash-lite` | 4/6 (2 wrong) · 2/2 | 6 · 1 · **2** · 2/3 | 1.9 s |
| `gpt-oss-120b` | 5/6 (1 wrong) · 2/2 | 7 · 1 · **1** · 3/3 | 49 s (past the budget) |

The one wrong edit on HELD with `gemini-2.5-flash` dropped words the card needed: "The standup happens at 9:30 on weekdays."
became "The standup happens at 10:00 ." That is why the edit is a proposal the user decides on, not a clean change. The two
"left" were a different store ("IndexedDB" → "Firestore") and "deleted once they are 90 days old" against "kept for 30 days".
Run files: `change-runs/`.

**Before it, in the same place:** the user's choice was "Keep mine" or the source's sentence in place of the card's words.
Now the proposed version is the card with one value changed. Six of nine come out exactly right, and two stay as before.

## 2. U9: a changed fact on a reworded card is offered elsewhere (`impact.ts`)

Impact discovery read changed facts only from the clean changes. An escalated change gave none, so the user's other cards
repeating the old value were offered nothing.

Now the source's own text is compared too: before against after, line by line, with headings and table rows left out. Each
changed sentence gives a changed fact, whatever the cards say. The same fact found both ways is offered once. This needs no
model, so it is the same on every tier.

## 3. Placement on the web path (`src/ai/router/routeByAI.ts`)

"Ask AI to decide" without the local model now asks the same step as with it (`relate_placement`, `placeByAI`). It runs over
the router's top three cards instead of the descent's. Its answer becomes the dialog's choice through the same code
(`semanticRoute.ts` `withOption`): the card and the edit, preselected and never applied by themselves. Cards outside any
section are now included as "(not in a section)", on both paths. `route_content` remains only as the fallback when the step
gives no answer.

**Measured on 5f dev, router path:**
- The router alone placed 8/60 (13%), and trapped 16/20.
- The router's top three plus `gemini-2.5-flash` placed 24/60 (40%), and trapped 6/20.
- The descent path, for comparison, placed 35/60.

The gap is retrieval: the right card is in the router's top three for 27/47 cases, against 38/47 for the descent's. The model
step itself is the same.

**Held-out on the router path: not scored.** Scoring the sealed set is the owner's decision (#21), and the run was not
approved in this session. To score it:

    PLACE_SET=heldout PLACE_BASE=router PLACE_MODELS=google/gemini-2.5-flash npx vitest run --config vitest.contract.config.ts relatePlacement

**2026-12-08: approved by the owner. Three attempts stopped before any score; the fourth scored (below).**
- **`gemini-2.5-flash` is retired on AICredits.** It is still listed, but every call answers HTTP 404 "no longer available on
  the upstream provider", so the run stopped at its first call.
- **The owner chose `gemini-3.5-flash` instead**, scored on the held-out directly with no dev run first. That run stopped after
  about 27 s on HTTP 402: the AICredits wallet is empty.
- After the owner topped the wallet up, a third run stopped after about 148 s on HTTP 402 "API Key Budget Exceeded": the
  API key has its own spending cap, set separately at aicredits.in/dashboard/keys.
- Nothing was computed, written or read, so the score is still unseen (#21 records all three attempts).
- To finish, once the key's cap is raised. `PLACE_REPLY_CACHE` keeps each reply as it arrives, outside the repo, so a run
  stopped part-way resumes without paying twice. The either-label report then re-scores the same answers, about 40 calls in
  all:

      PLACE_SET=heldout PLACE_BASE=router PLACE_MODELS=google/gemini-3.5-flash PLACE_REPLY_CACHE=<scratch file> npx vitest run --config vitest.contract.config.ts relatePlacement

**Scored 2026-12-08, once, after the owner raised the key's cap.** The SHA-256 was checked first. One call per case, 40 in
all; the either-label report re-scored the same answers. Results are in
`placement-runs/heldout-router-2026-12-08T16-39-08-030Z.*`.

| held-out, 40 cases | Placed | Into card | Action | Item | Nowhere | Duplicate | Trapped ↓ |
|---|---|---|---|---|---|---|---|
| Router alone (the web default) | 5 (12.5%) | 0/32 | 6 | — | 1/3 | 0/5 | 10/13 |
| Router top 3 + `gemini-3.5-flash` | **20 (50%)** | 20/32 | 22 | 16/17 | 3/3 | 4/5 | **1/13** |

- **Either label on #21's 5 disputed cases:** 5/40 for the router alone, and 21/40 with the model.
- **Against the Phase C bar:** that bar was written for the local path (placed at least 15 points above the step's base,
  and no more traps). No bar was set for this path in advance. Applied here, it passes: +37.5 points placed, and 1/13
  trapped against 10/13.
- **Against the local path:** with the local model and `gemini-2.5-flash` the score was 21/40, trapped 1/13. The router's
  top three hold the right card less often (22/32, against 31/32 for the descent), but its placement scored about the same.
  The models differ, so this doesn't separate the two paths.

**Every other measurement on this page, and the rest of #20's, used `gemini-2.5-flash`**, which is retired. Its successors
haven't been measured on any dev set yet. This held-out score is the only `gemini-3.5-flash` measurement so far, and it was
taken without a dev run first (the owner's choice).

## 4. In the app (2026-11-30)

The server was a web-default worktree (HEAD `1fc024b` plus these files) on :3107, with no semantic placement and no local model.

**Scripted, no AI cost:** `e2e/local/unclearChange.local.spec.ts`, 1/1 passed. The browser's AI calls are answered in the
test, so the card is in the model's own words every time.
- The update escalated "The gateway retries requests exactly five times." against "Retries happen three times.", and
  `relate_change` was asked.
- The escalation stayed "needs your input". It read "AI suggests a small edit in the card's own words: “five” → “three”", and
  its proposed version was the card with "exactly three times" and the rest of its wording unchanged.
- Applied by the user ("Apply update"), the card read exactly that.
- **U9:** the user's own card "Our worker retries five times before giving up." was offered “five” → “three”. No clean change
  carried the fact, so the offer came from the source text. "Update this too" changed it.

`e2e/local/placeContent.local.spec.ts` (the router with no model) passed 5/5, unchanged.

**Paid, U9 with a real model:** AICredits, `gemini-2.5-flash` as the decision model, distil notes. `e2e/ai/unclearChange.spec.ts`
passed 1/1, and the user's card was offered the change. That run's wording let the source card update cleanly, though, so no
card escalated and `relate_change` wasn't called. Whether a card escalates depends on the model's wording. The scripted run is
the one that isolates U9 and the step.

**Paid, placement on the web path:**
- **`e2e/ai/relatePlacement.spec.ts`, 2/2 passed**, the same checks as on the local path (§19.11):
  - "The Worker timeout is now 60 s." became "Change “Timeout” in row 3: “30 s” → “60 s”". Once accepted, only that cell
    changed, and no card was added.
  - "Every month the platform team rotates the API keys." became "Already says this — nothing to add".
- **`e2e/ai/placeContent.spec.ts`** (the older Stage 2d checks): every placement made one `relate_placement` call, with no
  fallback.
  - "Browser logins" went to the Sessions card and was written after review.
  - The ambiguous "data" case got a valid answer (the Cache card).
  - For "API keys" the step suggested "a new card in “Tokens”"; `route_content` used to pick the Tokens card.
  - The first run showed that answer as "No confident match: no card is close to this", which was a gap between the paths:
    the local path shows the AI's own suggestion. Fixed (`PlaceContentDialog.tsx`): either path now shows "Suggested: AI: a
    new card in “Tokens”", and a new card is still never picked on the AI's say alone.
  - The soft check now accepts either answer. It was widened after the run and has not been rerun.

**Found, not changed:** the update also removes the "Also in the source" card, which lists source sentences the cards don't
say word for word. The regenerated wording holds the source sentence, so the card goes whatever the user decides on the
escalation. This was the same before this change: "Keep mine" removed it too.
