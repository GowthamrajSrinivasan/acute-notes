# Knowledge Notes live run, 2026-11-17: C1c re-measure for R1

**Approved by the user 2026-11-17** ("pass R1 properly: approve paid live runs, fix what makes G1 fail, then switch the
default"). First live measurement since the 2026-10-20 offline fixes (check before retry, "Limit:" only when not
supported, G1 counted per card). Previous evidence: [knowledge-notes-live-2026-10-20.md](./knowledge-notes-live-2026-10-20.md).

## Short version

- **G1 is met on all 7 fixtures** (median share of cards in Needs review ≤ 15%), against 1 of 7 on 2026-10-20.
  Fixture 5 met it only after one offline fix (below), re-run live.
- **G3 and G4 hold on every run** of every fixture, as before.
- Spend: **$0.41** on OpenRouter (C1c $0.36, fixture 5 re-run $0.05). The key has $5.93 left.
- **Not yet R1.** Still open: the golden cases (13 × 3), G2's planted distortions read per run, G8 (the judge isn't
  built), G9, and the comprehension study before R1 is announced. See "Left for R1".

## Setup

- OpenRouter `google/gemini-2.5-flash`, no decision model, model check on (OD5b). Same setup as 2026-10-20.
- `e2e/ai/fidelity.spec.ts` with `ACUTE_NOTE_MODEL=distil`, 3 runs per fixture, one invocation per fixture
  (`-g "Fixture.N.—"`), `--trace off`, own `--output`.
- Run from a snapshot of the working tree on its own dev server (`127.0.0.1:3100`): the shared `:3000` server was
  returning HTTP 500 ("Jest worker encountered 2 child process exceptions") and belongs to another session.
  `.env.development.local` (another lane's AI consistency check) was left out of the snapshot.
- Artefacts (gitignored, like earlier runs): `.ai/docs/fidelity-runs/2026-11-17-distil/<fixture>/`; fixture 5's
  pre-fix runs are in `f05-service-config-docs.before-fix/`.

## Results

Median (worst) of 3 runs. NR = Needs review.

| Fixture | Cards in NR, median (worst) | Model check, all runs: supported / partly / not | NR reasons | G1 | G3 | G4 | 2026-10-20 NR median |
|---|---|---|---|---|---|---|---|
| 4 Hedged prose | 0% (7.1%) | 35 / 0 / 1 | ai_check 1 | met | met | met | 31.3% |
| 5 Docs with code and config, before the fix | 20% (40%) | 14 / 0 / 0 | uncited_card 4 | not met | met | met | 0% |
| 5 after the fix (re-run) | 0% (0%) | 18 / 0 / 0 | none | **met** | met | met | |
| 6 Compound caveats | 0% (0%) | 19 / 0 / 0 | none | met | met | met | 28.6% |
| 7 Meeting notes | 9.1% (18.2%) | 29 / 0 / 4 | ai_check 4 | met | met | met | 25% |
| 8 Trade-off argument | 10% (11.1%) | 26 / 2 / 0 | ai_check 4 | met | met | met | 18.2% |
| 9 Chat reply | 0% (0%) | 20 / 0 / 0 | none | met | met | met | 22.2% |
| 10 Update series v1 | 0% (20%) | 24 / 0 / 2 | ai_check 2 | met | met | met | 23.1% |

- What keeps the remaining cards in review is the model check's "not supported" or "partly" on a card: real findings
  the reader should see, not rule false alarms.
- Canvas words are still 2–3.5× the source on these small fixtures (observed, not gated).

## The fix: one card in two nodes shares its citations

- **Found:** fixture 5's "annotated" sections are a prose node plus a notes node ("¹ …") linked with `explained_by`, as
  the section kind asks (`sectionKinds.ts`). The model cited one of the two but not the other, so the other was flagged
  `uncited_card` and its card went to Needs review (4 flags over 3 runs).
- **Why it matters beyond G1:** the checks already read the pair as one card (`cardViews`), but on the canvas they are
  two blocks, and the uncited one had no source chip.
- **Change** (`src/ai/fidelity/knowledgeCheck.ts`, `annotateDistil`): a node that gave no `cites` at all, directly linked
  by `explained_by` (either way) to nodes that did, takes their units and is marked `__citesShared`. Never for
  analysis, structure, blocks by reference or an explicit empty `cites`. The model check still judges the node against
  those units, so a wrong pairing is still caught. Test in `knowledgeCheck.test.ts`.
- **Re-run:** fixture 5 × 3, 0 cards in review. Fixtures 4 and 6–10 ran before the fix. It only affects nodes that would
  have been flagged uncited, and none of their NR reasons were `uncited_card`.

## Left for R1 (plan §9)

| Gate | Status after this run |
|---|---|
| G1 | **Fixtures: met 7/7.** Labelled-set false alarms: met with the model check (OD5b, 2026-10-20) |
| G2 | Model check recall met on the labelled set (OD5b). Still to read: every planted distortion in fixtures 4, 6 and 8 flagged on every run |
| G3, G4 | Met on every run |
| G5 | Local e2e U1–U5 green 2026-11-17 (`knowledgeNotes.local.spec.ts`) |
| G7 | Unit suite, golden replay and local e2e green; `preserve` snapshots unchanged |
| G8 | **Judge not built.** Then the comprehension study (people) before R1 is announced |
| G9 | Token totals recorded (`token-usage-cost.md`); comparison with the preserve baseline not done |
| G10 | Local e2e U6–U7 green 2026-11-17 |
| Golden | 13 cases × 3 attempts not rerun since 2026-10-20 (gate 1 passed 2 of 7 then) |
