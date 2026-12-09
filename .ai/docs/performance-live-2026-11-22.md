# Note creation and update latency, live run 2026-11-22

**Approved by the user 2026-11-22** ("proceed with real test"), after the latency audit and fixes 2, 3, 6, 7, 8
(lanes file row "Performance fixes"). Spend: **$0.17** on OpenRouter (usage $9.0753 → $9.2486).

## Short version

| Step (what the user waits for) | Before, median (range) | After, median (range) | Change | Model calls before / after |
|---|---|---|---|---|
| New one-part note: click Visualize → review bar | 12.5 s (12.4–15.0) | **4.8 s** (4.7–6.3) | **−62%** | 3, 3, 2 / 1, 1, 1 |
| New multi-section note (`pricingAnswer.md`) | 14.9 s (11.7–15.5) | **9.2 s** (8.5–9.7) | **−38%** | 7, 9, 8 / 8, 9, 7 |
| Update: one section edited, one removed, one added | 17.8 s (16.0–18.0) | **4.4 s** (3.9–4.5) | **−75%** | 11, 9, 8 / 3, 3, 3 |
| Accept (click → review bar closed), each of the three | 0.5–0.8 s | 0.3–0.9 s | no clear change | — |

Median model call as the browser saw it: `generate_visual_plan` 6.2 s → 3.2 s, `outline_document` 4.5 s → 1.8 s,
`generate_section_analysis` 3.3 s → 2.3 s.

## What the numbers show

- **Multi-section note (−38%, same number of calls):** only the warm Copilot client (fix 2) applies here, so this is
  its effect. Each call no longer starts and stops a Copilot CLI process, and a 5-section fan-out no longer starts 5 at
  once.
- **One-part note (−62%):** no outline call (fix 3) plus fix 2. Before made 2–3 calls in a row, after makes one.
- **Update (−75%):** before, removing a section re-outlined and regenerated the whole document (8–11 calls). After:
  the outline and generation for the added section, plus the edited section's regeneration, run in parallel (fix 6).
  The removed section's objects are proposed for removal.
- **Per-call times fell by more than the ~1.2 s setup measured offline.** The extra comes from 5–6 CLI processes
  starting at once competing for CPU (~2 s each in the offline probe). Provider variance can't be ruled out with 3
  samples a side.
- **Accept (fix 7) shows no measurable change on this small canvas.** The deferred index sync matters on large
  workspaces; this test didn't have one. Not claimed as a win.

## Method

- Two snapshots of the same working tree, each on its own webpack dev server (`:3100` before, `:3200` after;
  `node_modules` linked by junction; `.env.development.local` left out). "Before" undid fixes 2, 3, 6, 7 in exactly 4
  files (`aiHost.ts` back to HEAD, `SKIP_OUTLINE_FOR_ONE_PART = false`, the removed-section and early-start changes in
  `update.ts`, `afterCommit` in the click). Fix 8 (temp folders) has no latency effect. The shared `:3000` server
  (another session) was not used.
- OpenRouter `google/gemini-2.5-flash`, no decision model: the same setup as the 2026-11-17 run. Preserve mode (the
  default).
- Spec: [e2e/ai/latency.spec.ts](../../e2e/ai/latency.spec.ts) (new). It asserts nothing about calls, so the same spec
  runs on both builds. Order: after, before, after, before, after, before, then one extra before.
- **One run failed and is excluded:** before #1 timed out in the 30 s preflight call while its server was still
  compiling the workspace page (2.5 min under webpack; the warm-up had only loaded `/`). The spec never ran. Replaced by
  before #4.
- Raw results: [perf-runs/2026-11-22-latency.jsonl](./perf-runs/2026-11-22-latency.jsonl) (one line per step, with
  each call's task and duration).

## Not covered

- Distil mode (opt-in): its card-meaning check calls (audit finding 3) weren't changed or measured.
- A canvas that already has notes, where Visualize defaults to "Merge into existing notes" (audit finding 4). The spec
  picks "Add as new notes".
- Large workspaces (fix 7), other providers, and the server deployment mode (fix 2 is local mode only).
