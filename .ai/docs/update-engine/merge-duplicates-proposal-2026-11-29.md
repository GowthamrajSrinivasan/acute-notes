# #20 Phase B: duplicates on "Merge into existing notes" — proposal

**Date:** 2026-11-29 · **For:** the product owner, and engineers working on the update engine and topic merge ·
**Status:** approved to build and measure with paid runs (product owner, 2026-11-29: "go ahead with duplicates on merge").
Decisions marked *provisional* are mine, made so the work isn't blocked, and can be changed.
**Plan item:** #20, the rest of the 5e "relate" call ([plan](../intelligent-update-engine-plan.md) §13.6, §19.9). Phase A
covered "Update this too" offers.

---

## 1. What happens today (found while preparing this)

A merge files new content under the notes' topics (`assign_to_topics`). It then matches each statement of a part to the
topic's statements (`match_statements`, decision model first): `repeats`, `replaces`, `adds` or `new`.

1. **Word-for-word repeats are caught before any model call.** A block is left out when the notes hold at least 85% of its
   words under one topic (`compose.ts` `repeatOf`), and that works across topics.
2. **A rewording the model correctly calls `repeats` is usually overruled.** `guarded` distrusted every `repeats` whose
   wording rules read as SUPERSEDES. That covers most rewordings: 3 of 5 probes, including a pure reordering with every word
   shared. The overruled statement becomes one of two things:
   - `replaces`: the notes' own sentence is swapped for the incoming wording, a pointless "updated";
   - `adds`: when fewer words match, the rewording is filed beside the original. That is a duplicate.
3. **Even a kept `repeats` was dropped only on the in-place path.** A part with no `replaces`/`adds` takes the append path,
   and there only the word-for-word filter applied. So a reworded repeat was filed.
4. **A rewording filed under another topic is never compared with that topic.** `match_statements` looks only inside the
   assigned topic, and nothing else reads meaning across topics.

## 2. What is proposed

**B1, no model call (built and tested offline):**
- **Trust the model's `repeats` for a rewording.** `reallyRepeats` now trusts a SUPERSEDES pair when the newer statement
  brings no number, no identifier and no name (a capitalised word inside the sentence) that the older one lacks.
  Contradictions (a negation) and new numbers are still never trusted. On the probes, the 5 rewordings stay repeats, and the
  7 real changes stay changes: IndexedDB → Firestore, Berlin → Munich, "once a week on Sunday", enabled/disabled, "leave out",
  500 → 800 entries, Node 20 → 22.
- **Honour `repeats` on the append path too.** Repeats are left out there as well. A passage made only of repeats counts as a
  passage already in the notes. A repeat cut from a passage that keeps other text counts as a statement already in the notes.
  The merge notice already shows both counts.

**B2, one small model call (to build and measure):** catch a reworded repeat filed under another topic.
- **Candidates, no model call:** for each statement the merge is about to file as new, find up to 3 statements under *other*
  topics that share at least a third of its words. A statement with no candidate isn't checked.
- **The question:** one call (`find_repeats`, decision model first, up to 10 statements per call, at most 20 per merge).
  "Does this new statement say what one of these notes statements already says, the same fact with the same value, in any
  words? If it adds anything (a value, a name, a condition, a detail), it isn't a repeat." The answer for each statement is
  the candidate it repeats, or `none`.
- **What the answer can do:** it can only leave a statement out. The B1 guard applies to every answer, so a repeat that
  would lose a number, a name or a negation is filed anyway. Left-out statements are counted in the notice: "N already in
  your notes left out (under another topic)". The call never edits the notes.
- **When it runs** (provisional): only for notes made with AI, not for economy imports, only when there is a candidate, with
  a 20 s budget. Any failure files everything as today.

## 3. Cost and latency

B2 makes one call of about 1–2k tokens on the decision model, and only on merges with cross-topic candidates. Most merges
have none, so they make no extra call. It adds a few seconds when it runs.

## 4. How it is checked (gates)

1. **Offline:**
   - B1: the probes in `mergeRepeats.test.ts`, plus a merge whose reworded repeat is left out.
   - B2: a mock model, covering candidate selection, the guard, failure (everything filed) and the notice.
2. **Paid pair measurement** (contract test, AICredits). Pairs of a new statement and a notes statement under another
   topic: is it a repeat? The prompt is tuned on **DEV** only. **HELD** is written below, before any run, and run once.
   **Gate on HELD, after the guard, for `google/gemini-2.5-flash`:**
   - **at most 1 of 12 non-repeats left out**, because leaving out new information loses it;
   - **at least 9 of 12 repeats caught.**

   `gemini-2.5-flash-lite` and `gpt-oss-120b` are measured for comparison.
3. **Paid in-app merge:** notes with two topics, and new content that files under the first topic a rewording of what the
   second topic says, plus one new statement. Only the new statement may be filed, and the notice must say one was left out.

## 5. Provisional decisions

| # | Decision | Why |
|---|---|---|
| DB-1 | B1 ships without a model call | The model has already answered `repeats`; only the guard and the append path changed. |
| DB-2 | B2 can only leave a statement out, under the B1 guard | Losing new information is the costly error. |
| DB-3 | B2 candidates come from word overlap (at least a third of the words), up to 3 per statement | Bounded, and free. A rewording with less in common isn't caught; that is accepted for now. |
| DB-4 | B2 runs only for notes made with AI, not for economy imports | Same as `match_statements`. |
| DB-5 | Decision model first, 10 per call, at most 20 per merge, 20 s budget, everything filed on failure | Same as Phase A. |

---

## 8. Results (2026-11-29)

### B1: same-topic rewordings

**Built** in two parts.
- **The guard:** `statementMatch.ts` `reallyRepeats` and the new `namesHeld`.
- **The append path:** `merge.ts` passes repeats to `composeMerged` as `repeats`. In `compose.ts`, a passage made only of
  repeats counts as a passage left out; a repeat cut from a passage that keeps other text counts as a statement already in
  the notes.

**Tested** in `mergeRepeats.test.ts`: the guard probes (5 rewordings stay repeats; 7 changes never do) and a merge with a
scripted model.

**Addendum, found by the first in-app run, measured before shipping.** The guard was not the only cause. The merge prompt
defined "repeats" as "says the same as that statement". So `gemini-2.5-flash` answered `adds` for a rewording of *part* of a
longer sentence, and filed it beside the original. The wording now says:
- "repeats": it says "all of it or only a part of it … and nothing that statement doesn't";
- "adds": it says "something that statement doesn't".

The same change was made to the typed decision model's question.

The same measurement found a second problem. `gemini-2.5-flash` answered a multi-item request in **one JSON block per item**,
and only the first block was read, so the rest of a multi-part merge fell back to word matching. The prompt now asks for one
JSON object. The runtime's parser is frozen, so it is unchanged.

**Measured:** `matchRepeats.contract.test.ts`, answers in `match-runs/`. 24 HELD pairs were written before the new wording's
first run: 12 rewordings (half of them partial), 6 additions and 6 changes.

| Model | Rewordings kept as repeats | Additions/changes lost as repeats | Per call |
|---|---|---|---|
| `gemini-2.5-flash` | **11/12** | **0/12** | 2.7 s |
| `gemini-2.5-flash-lite` | 11/12 | 0/12 | 1.7 s |
| `gpt-oss-120b` | 11/12 | 0/12 | 43 s |

The one miss for every model is "Files above 10 MB can't be uploaded": the guard reads "can't" as a negation, so it stays an
edit. On DEV, after the one-object fix, `gemini-2.5-flash` kept 4/6, and nothing was lost. Its misses were a guard reading
("twelve months" for "a year") and `adds` answers, which file the statement as before.

### B2: cross-topic rewordings

**Built:** `crossTopicRepeats.ts` (the `find_repeats` task, candidates, the guarded check and the notice), called from
`merge.ts` for notes made with AI that aren't economy imports. Tested with a mock model in `mergeRepeats.test.ts`.

**Measured:** `findRepeats.contract.test.ts`, answers in `repeat-runs/`, scored after the guard. The prompt was tuned on DEV:
the first DEV run left out "…and owners are warned a month before" as a repeat, so the prompt now says every part of the new
statement must already be said. HELD was then run once:

| Model | Repeats caught (of 12) | Non-repeats wrongly left out (of 12) | Per call |
|---|---|---|---|
| `gemini-2.5-flash` | **7** | **0** | 2.1 s |
| `gpt-oss-120b` | 9 | 0 | 19 s |
| `gemini-2.5-flash-lite` | 8 | 1 (lost "and admins can change that") | 1.8 s |

**Gate 2 as written fails for `gemini-2.5-flash` on recall:** 7 of 12, against a bar of 9. The costly error is zero. Every
miss is a repeat left in, which is what happens today:
- R11 was blocked by the guard ("leave … out" reads as a negation);
- R2, R3 were judged conservatively;
- R4, R6 were arguably right ("Support answers within one business day" widens a Pro-only rule; "off unless an admin turns
  them on" adds who can).

The labels were not changed after the run. **Provisional decision (DB-6): B2 stays on.** Every outcome is the same as today
or better, at one small call only when there are cross-topic candidates. The owner can switch it off (it is one condition in
`merge.ts`).

### Gate 3, in the app

`e2e/ai/mergeDuplicates.spec.ts`, AICredits, decision model `gemini-2.5-flash`, production notes (distil unticked).
- **First run:** B2 passed (one `find_repeats` call, 342 tokens in, the rewording left out). B1 failed (`adds`, as
  described above).
- **After the wording fix: 2/2 passed.**
  - B2: "Each workspace lives in IndexedDB…", filed under AI access, was left out; only "Requests are signed with the user's
    key." was filed. The notice said "AI found 1 new statement your notes already say under another topic, so it was left
    out."
  - B1: `match_statements` answered `repeats`. Only "Thumbnails are generated on upload." was filed, and the notes kept their
    own sentence. The notice said "1 already in your notes left out".

**Verification (offline):** `src/ai/{merge,ingest,reconcile,usage,import}` 704 passed; `tsc` and `eslint` clean. On HEAD plus
only these files (a worktree): merge and ingest, 284 passed; `tsc` clean.

---

## Appendix: the HELD set (fixed before any run)

Each row is a new statement filed under one topic, and a notes statement under another topic. Is it a repeat?

| # | New statement | Notes statement (another topic) | Repeat? |
|---|---|---|---|
| R1 | Each workspace lives in the browser's IndexedDB. | Every workspace is stored in IndexedDB on the user's device. | yes |
| R2 | API keys never reach our servers. | Keys are stored encrypted in the browser and are never sent to our servers. | yes |
| R3 | The release is planned for March. | Version 2 ships in March. | yes |
| R4 | Support answers within one business day. | Pro subscribers get support replies within one business day. | yes |
| R5 | Nightly backups are kept for a week. | Backups run every night and are kept for 7 days. | yes |
| R6 | Write tools are off unless an admin turns them on. | Write tools are disabled by default. | yes |
| R7 | The team works on the canvas editor first. | The team is focused on the canvas editor first. | yes |
| R8 | Sessions end after half an hour of inactivity. | Idle sessions expire after 30 minutes. | yes |
| R9 | Tool calls are written to the audit log. | The server logs every tool call to the audit log. | yes |
| R10 | Attachments are saved as blobs beside their documents. | Images and attachments are kept as blobs next to the documents that use them. | yes |
| R11 | Exports leave the API keys out. | Exports do not include keys. | yes |
| R12 | Each client may hold five sessions at once. | Each client may open at most 5 concurrent sessions. | yes |
| R13 | Keys are stored encrypted and rotated every 30 days. | Keys are stored encrypted in the browser. | no (adds rotation) |
| R14 | Version 2 ships in April. | Version 2 ships in March. | no (value) |
| R15 | Support answers within one business day for every plan. | Pro subscribers get support replies within one business day. | no (widens to every plan) |
| R16 | Backups are kept for 30 days. | Backups run every night and are kept for 7 days. | no (value) |
| R17 | Read tools are disabled by default. | Write tools are disabled by default. | no (subject) |
| R18 | The team is focused on the mobile app first. | The team is focused on the canvas editor first. | no (value) |
| R19 | Idle sessions expire after 30 minutes, and admins can change that. | Idle sessions expire after 30 minutes. | no (adds a condition) |
| R20 | The server logs every tool call and its arguments to the audit log. | The server logs every tool call to the audit log. | no (adds arguments) |
| R21 | Images are compressed before they are stored. | Images and attachments are kept as blobs next to the documents that use them. | no (different fact) |
| R22 | Exports include the canvas layout. | Exports do not include keys. | no (different fact) |
| R23 | Each client may open at most 8 concurrent sessions. | Each client may open at most 5 concurrent sessions. | no (value) |
| R24 | Every workspace is stored in IndexedDB and synced to Firestore. | Every workspace is stored in IndexedDB on the user's device. | no (adds sync) |
