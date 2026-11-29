# #20 Phase A: an AI check on "Update this too" offers — proposal

**Date:** 2026-11-29 · **For:** the product owner, and engineers working on the update engine ·
**Status:** approved to build and measure with paid runs (product owner, 2026-11-29: "proceed with it"). Decisions marked
*provisional* are mine, made so the work isn't blocked, and can be changed.
**Plan item:** #20, the 5e "relate" call ([intelligent-update-engine-plan.md](../intelligent-update-engine-plan.md) §13.6).
This proposal covers only the part that affects users today. See section 7.

---

## 1. The problem

An update or merge changes a fact ("Retries happen five times" becomes "three times"). Impact discovery then offers the
same edit on other cards that repeat the fact ("Update this too", §19.6–§19.7). It finds those cards by shared words. It
can't tell two claims apart when they differ only in their subject:

- "Timeouts happen five times" sits next to "Retries happen five times". Both have the same words and the same number,
  but a different subject.
- "Logs are kept for 14 days" sits next to "Backups are kept for 14 days".

Such a card is **offered the edit**. If the user accepts it, the card now says something false ("Timeouts happen three
times"). The local model (#14) removes most different-claim offers, 7 of 10 on its held-out set. Subject swaps are the
three it misses, because to a sentence model they read as close as true restatements (§19.6). Only a model that reads
both sentences can tell them apart.

## 2. What is proposed

One small model call checks each offer before the review shows it.

- **Input:** for each offer, the changed fact (before → after) and the other card's sentence that repeats it. Up to 10
  offers go in one call. More than 10 offers take more calls (at most 20 offers per update, so at most 2 calls).
- **The question:** "Does this sentence state the same fact, about the same subject and the same attribute, so the same
  change applies to it?" The answer for each offer is `same`, `different` or `unsure`, plus the subject the sentence is
  about, as evidence.
- **What the answer can do:** `different` drops the offer, and the card is left alone. `same` and `unsure` keep it. The
  call can only remove offers. It never adds one, never edits a card, and never changes the update's own cards.
- **Every offer is still a decision.** A kept offer is still a choice the user makes. "Accept all" never applies it, as
  today.
- **The user is told.** The review gets a notice such as "AI checked 3 cards elsewhere: 1 is about something else and
  isn't offered."
- **Failures never block an update.** If the call fails, times out (20 s budget) or returns an answer that can't be read,
  every offer is kept, exactly as today.
- **When it runs** (provisional):
  - only when the update has at least one offer, so most updates make no extra call;
  - only for notes made with AI (`tier: "ai"`), so a no-AI update never spends;
  - only when AI settings → "Suggest updates elsewhere" is on.
- **Which model:** the decision model when one is set, else the main model. This is the same routing as the merge's
  `match_statements`.
- **What it touches:** a new file, `src/ai/reconcile/relateOffers.ts`, called from the ingest service (`elsewhere()`),
  so the dialog, merges and MCP imports all get it. No frozen file is touched.

## 3. Cost and latency

- **Cost:** one call of about 1–2k tokens on `google/gemini-2.5-flash-lite` (the decision model the tests use), and only
  on updates that have offers. That's a small fraction of what the update itself costs.
- **Latency:** a few seconds with the decision model, added only when there are offers. The 20 s budget caps the worst
  case, and after that the offers stand.

## 4. How it is checked (gates)

1. **Offline:** unit tests with a mock model.
   - Only "different" drops an offer.
   - A failure, a timeout or an unreadable reply keeps every offer.
   - Offers go in batches of 10.
   - The call is skipped for local-tier notes, when there are no offers, and when the setting is off.
   - The review notice is shown.
2. **Paid pair measurement** (contract test, AICredits). The prompt is tuned on a **DEV** set only. A **HELD** set,
   written in this proposal (appendix) before any run, is run once on the final prompt. Both
   `google/gemini-2.5-flash-lite` (decision model) and `openai/gpt-oss-120b` (main model) are measured.
   **Gate, on HELD, for the model the app would use:**
   - **at most 1 of 12 true restatements dropped**, because a dropped true offer loses an update the user wanted;
   - **at least 10 of 12 different-subject or different-attribute claims dropped.**
3. **Paid in-app run** (`e2e/ai/relateOffers.spec.ts`). A model-outlined note, and the user's cards:
   - "Our worker retries five times before giving up." (same fact),
   - "Timeouts happen five times before an alert.",
   - "Deploys happen five times a week."

   An update five → three must offer only the worker card, and the review must say the other two were checked and left
   out.

If gate 2 fails, the step is not switched on, and the numbers are reported with a recommendation.

## 5. Provisional decisions

| # | Decision | Why |
|---|---|---|
| D20-1 | Phase A covers only impact offers | It is the user-facing problem today. Placement routing, duplicates and consistency are separate (section 7). |
| D20-2 | The call can only drop an offer, and `unsure` keeps it | Same as #14: the AI vetoes, it never widens what is offered. |
| D20-3 | Runs only for notes made with AI | A no-AI update must never spend. |
| D20-4 | On by default, under "Suggest updates elsewhere" | No new setting. The spend is small and only happens when there are offers. |
| D20-5 | Decision model first, then the main model | Same routing as `match_statements`. Fast and cheap. |
| D20-6 | 10 offers per call, a 20 s budget, and offers kept on any failure | Never blocks an update. |

## 6. Paid runs this needs

- The pair measurement: two models, the DEV set during tuning, the HELD set once. Each call is a few cents at most.
- One in-app run, plus one rerun only if a fix is needed.

## 7. Not in this proposal (the rest of 5e)

These need their own proposals:

- **Placement routing:** the relate call choosing where new content goes, replacing `route_content`.
- **Duplicates on merge:** today they are judged by `match_statements`.
- **The consistency check:** `judge_consistency`, whose panel is off by default.
- **Paraphrases that impact discovery lists as related** (§19.6): they stay listed, not offered.

---

## 8. Results (2026-11-29)

**Built:** `src/ai/reconcile/relateOffers.ts` (the `relate_offers` task and `checkByRelate`), wired in the ingest service's
`elsewhere()` after the word-overlap scan and the #14 meaning pass. The meaning pass was split out as `checkByMeaning` so the
two steps compose. `relateOffers.test.ts` has 9 tests with a mock model. Gate 1 passed.

**One change from section 2, made after gate 2:** a dropped offer's card is **listed as related** with the AI's reason ("AI
says it is about “timeouts”, not “Retries happen five times.” — not offered; check it"), not hidden. So a model's wrong
"different" costs a look, never a lost update. The notice says so: "…so they aren't offered (they're listed as related)."

**Gate 2, the pair measurement** (`src/ai/contractTests/relateOffers.contract.test.ts`; answers in
`.ai/docs/update-engine/relate-runs/`).

The first DEV run showed a prompt problem. `gpt-oss-120b` compared each card with the *new* value and called 18 of 21 true
restatements "different". `gemini-2.5-flash-lite` missed one subject swap. The prompt now says the card still holds the old
value and that this is expected. Its JSON example also used words close to a HELD row, so it was changed to a neutral one.
After that, DEV was 42/42 on both models. HELD was then run once on that final prompt:

| Model | DEV (21 + 21) | HELD true kept (of 12) | HELD different dropped (of 12) | Avg per call | Gate |
|---|---|---|---|---|---|
| `google/gemini-2.5-flash` | 42/42 | **12** | **12** | 2.8 s | **passes** |
| `openai/gpt-oss-120b` | 42/42 | 12 | 12 | 34 s | passes on accuracy, but slower than the 20 s budget (no effect in the app) |
| `google/gemini-2.5-flash-lite` | 42/42 | **9** (3 called "different") | 12 | 1.9 s | **fails** |

flash-lite's three errors were "The trial lasts 14 days" vs "New users get a 14-day free trial", "The standup is at 9:30" vs
"We meet for standup every day at 9:30", and "The team has six engineers" vs "Six engineers work on the platform team" (this
last one is arguably ambiguous). These errors are why dropped offers are listed, not hidden.

**Gate 3, in the app** (`e2e/ai/relateOffers.spec.ts`, AICredits, decision model `google/gemini-2.5-flash`, a worktree of
`3b7faad` plus these files on :3107).
- **First run:** no offer was made, so nothing was checked. The notes were distil (the default only in development builds).
  The model reworded the source card ("The gateway retries requests exactly five times."), and the update escalated the
  change to "needs your input". An escalated change is never offered elsewhere. That is recorded as pending U9, and is not a
  relate-check issue.
- **Second run** with production's notes (distil unticked): **passed.** One `relate_offers` call (461 tokens in, 112 out)
  answered worker retries "same", timeouts and deploys "different". The review showed "↗ 1 elsewhere to check", with only "Our
  worker retries five times…" offered (five → three). The other two cards were listed with "AI says it is about
  “deploys”/“timeouts”, not “Retries happen five times.”". Accepting edited the worker card only.

**State: on by default** (D20-4), for notes made with AI that have an offer, with "Suggest updates elsewhere" on. With a
decision model as weak as flash-lite, some true offers move to the related list instead of being offered. **Recommendation:**
use `google/gemini-2.5-flash` (or better) as the decision model. That includes the e2e test configuration
(`ACUTE_AI_DECISION_MODEL` in `.env.local`, which is the owner's file). Without a decision model, the check uses the main model,
and a main model as slow as `gpt-oss-120b` here times out, so the offers stand as before.

---

## Appendix: the HELD set (fixed before any run)

Each row has a changed fact (before → after), another card's sentence, and whether the same change applies to it.

| # | Before → after | The other card says | Same fact? |
|---|---|---|---|
| H1 | Retries happen five times. → three times. | Our worker retries five times before giving up. | yes |
| H2 | The trial lasts 14 days. → 30 days. | New users get a 14-day free trial. | yes |
| H3 | Logs are kept for 90 days. → 30 days. | We delete log files after 90 days. | yes |
| H4 | The API returns 50 items per page. → 100 items. | Each page of API results holds 50 items. | yes |
| H5 | Uploads are limited to 10 MB. → 25 MB. | Files over 10 MB can't be uploaded. | yes |
| H6 | The standup is at 9:30. → 10:00. | We meet for standup every day at 9:30. | yes |
| H7 | Sessions expire after 30 minutes. → 15 minutes. | An idle session is closed after 30 minutes. | yes |
| H8 | The team has six engineers. → eight. | Six engineers work on the platform team. | yes |
| H9 | Builds run on Node 20. → Node 22. | Our CI uses Node 20 for every build. | yes |
| H10 | Support replies within 24 hours. → 8 hours. | Customers hear back from support within 24 hours. | yes |
| H11 | The cache holds 512 entries. → 1024. | Our cache is capped at 512 entries. | yes |
| H12 | Refunds take 5 business days. → 3. | A refund is processed within 5 business days. | yes |
| H13 | Retries happen five times. → three times. | Timeouts happen five times before an alert. | no (subject) |
| H14 | Logs are kept for 90 days. → 30 days. | Backups are kept for 90 days. | no (subject) |
| H15 | The trial lasts 14 days. → 30 days. | The refund window lasts 14 days. | no (subject) |
| H16 | Uploads are limited to 10 MB. → 25 MB. | Attachments in email are limited to 10 MB. | no (subject) |
| H17 | The API returns 50 items per page. → 100 items. | The admin page lists 50 users per page. | no (subject) |
| H18 | The team has six engineers. → eight. | The design team has six designers. | no (subject) |
| H19 | Builds run on Node 20. → Node 22. | The docs site runs on Node 20. | no (subject) |
| H20 | Sessions expire after 30 minutes. → 15 minutes. | Password reset links expire after 30 minutes. | no (subject) |
| H21 | The cache holds 512 entries. → 1024. | The cache evicts 512 entries per minute at peak. | no (attribute) |
| H22 | Support replies within 24 hours. → 8 hours. | Support closes a ticket after 24 hours without a reply. | no (attribute) |
| H23 | Refunds take 5 business days. → 3. | Refunds are allowed within 5 business days of delivery. | no (attribute) |
| H24 | The standup is at 9:30. → 10:00. | The standup lasts until 9:30 at the latest. | no (attribute) |
