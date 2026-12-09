/**
 * G3.3 through the pipeline (mock model): a document that changes its mind is drawn with the later statement only; the earlier one
 * is on the section's "Changed over time" page, kept with the version, and never sent to the model or re-added by the safety net.
 */
import { describe, expect, it } from "vitest";
import type { ChangeSet } from "@/ai/changes/changeSet";
import type { AIRequest } from "@/ai/types";
import { mergeIntoSource } from "@/ai/merge/merge";
import { visualizeContent } from "@/ai/visualize/visualize";
import type { AIRuntime } from "@/ai/runtime";
import { accepted, context, firstRun, modelReply, parse, response, runtimeWith, update } from "@/testUtils/reconcileHarness";

const DOC = `## Storage

We store every workspace in Firestore. Attachments stay as blobs. Actually, we switched to Postgres for workspaces.

## AI access

Users bring their own AI. The app never ships a model key.
`;
const PAIR = { section: "u1", earlier: "We store every workspace in Firestore.", later: "Actually, we switched to Postgres for workspaces." };

/** The mock model: the revision pair for find_revisions (the Storage section is the only one asked about), a plan otherwise. */
function scripted(revisions: unknown[] = [PAIR]) {
  return runtimeWith((req: AIRequest) => (req.task === "find_revisions" ? response(JSON.stringify({ revisions })) : modelReply(req)));
}
const tasks = (spy: ReturnType<typeof runtimeWith>["spy"]) => spy.mock.calls.map((c) => c[0]!.task);
const trailOf = (set: ChangeSet) => set.changes.find((c) => c.kind === "create_page" && /§ trail$/.test(c.stableNodeKey ?? ""));

describe("G3.3 — a document that changes its mind", () => {
  it("first run: the model never sees the replaced statement; the section's 'Changed over time' page keeps it; the version stores it", async () => {
    const { runtime, spy } = scripted();
    const set = await firstRun(DOC, runtime, "architecture");
    expect(tasks(spy)).toContain("find_revisions");
    const generated = spy.mock.calls.map((c) => c[0]!).filter((r) => r.task === "generate_visual_plan").map((r) => r.prompt).join("\n");
    expect(generated).toContain("we switched to Postgres");
    expect(generated).not.toContain("in Firestore");
    expect(JSON.stringify(trailOf(set))).toContain("Was “We store every workspace in Firestore.” — now “Actually, we switched to Postgres for workspaces.”");
    expect(set.contentSource).toMatchObject({ text: DOC, revisions: [{ unit: "Storage", earlier: PAIR.earlier, later: PAIR.later }] });
  });

  it("an unchanged re-send asks nothing again and proposes nothing", async () => {
    const { runtime, spy } = scripted();
    const a = accepted(await firstRun(DOC, runtime, "architecture"));
    spy.mockClear();
    const r = await update(a, DOC, runtime);
    expect(tasks(spy)).not.toContain("find_revisions");
    expect(r.changeSet).toBeNull();
  });

  it("editing that section asks about it again; the trail follows what the text says now", async () => {
    const { runtime, spy } = scripted([{ section: "u1", earlier: "We store every workspace in Firestore.", later: "Actually, we switched to SQLite for workspaces." }]);
    const a = accepted(await firstRun(DOC, runtime, "architecture"));
    spy.mockClear();
    const r = await update(a, DOC.replace("Postgres", "SQLite"), runtime);
    expect(tasks(spy)).toContain("find_revisions");
    expect(r.changeSet!.contentSource!.revisions).toEqual([{ unit: "Storage", earlier: PAIR.earlier, later: "Actually, we switched to SQLite for workspaces." }]);
  });

  it("a merge asks nothing new (its own contradictions are choices) and keeps the revisions still in the text", async () => {
    const { runtime, spy } = runtimeWith((req: AIRequest) =>
      req.task === "find_revisions" ? response(JSON.stringify({ revisions: [PAIR] })) : req.task === "assign_to_topics" ? response(JSON.stringify({ assignments: [{ part: "p1", topic: "t2" }] })) : modelReply(req),
    );
    const a = accepted(await firstRun(DOC, runtime, "architecture"));
    spy.mockClear();
    const r = await mergeIntoSource({ ...a, text: "## Access notes\n\nKeys are encrypted in the browser.\n", operationId: "op_m", title: "Merge", context }, runtime, { parseMarkdown: parse });
    expect(tasks(spy)).not.toContain("find_revisions");
    expect(r.changeSet!.contentSource!.revisions).toEqual([{ unit: "Storage", earlier: PAIR.earlier, later: PAIR.later }]);
  });

  it("a document without a revision cue asks nothing", async () => {
    const { runtime, spy } = scripted();
    await firstRun(DOC.replace("Actually, we switched to Postgres for workspaces.", "Backups run nightly."), runtime, "architecture");
    expect(tasks(spy)).not.toContain("find_revisions");
  });
});

describe("the outline doesn't wait for the revision check (performance audit 2026-12-09)", () => {
  /** find_revisions answers `revisions` once an outline call has started (or after 2 s, when the two run one after the other). */
  /** A new Visualize through the AI path (these notes are short enough for the local tier otherwise). */
  const visualizeWithAI = async (text: string, runtime: AIRuntime) =>
    (await visualizeContent({ text, operationId: "op_1", title: "Visualize", context, forceAI: true }, runtime, { parseMarkdown: parse })).changeSet;
  function racing(revisions: unknown[]) {
    let outlineStarted!: () => void;
    const started = new Promise<boolean>((r) => (outlineStarted = () => r(true)));
    const seen = { overlapped: undefined as boolean | undefined, outlines: [] as AIRequest[] };
    const run = runtimeWith(async (req: AIRequest) => {
      if (req.task === "outline_document") {
        seen.outlines.push(req);
        outlineStarted();
        // A valid outline: one section per part (a plan here would be repaired with a second call).
        const parts = [...new Set(req.prompt.match(/\[u\d+\]/g) ?? [])].map((p) => p.slice(1, -1));
        return response(JSON.stringify({ summary: "S", sections: parts.map((p, i) => ({ id: `s${i + 1}`, label: `Part ${i + 1}`, kind: "notes", parts: [p] })), links: [] }));
      }
      if (req.task === "find_revisions") {
        seen.overlapped = await Promise.race([started, new Promise<boolean>((r) => setTimeout(() => r(false), 2_000))]);
        return response(JSON.stringify({ revisions }));
      }
      return modelReply(req);
    });
    return { ...run, seen };
  }

  it("no revision found: the outline started alongside the check is the one used, asked once", async () => {
    const { runtime, seen } = racing([]);
    const set = await visualizeWithAI(DOC, runtime);
    expect(seen.overlapped).toBe(true);
    expect(seen.outlines).toHaveLength(1);
    expect(seen.outlines[0]!.prompt).toContain("in Firestore");
    expect(set.changes.length).toBeGreaterThan(0);
  });

  it("a revision found: the early outline is cancelled and the revised text is outlined", async () => {
    const { runtime, seen } = racing([PAIR]);
    await visualizeWithAI(DOC, runtime);
    expect(seen.overlapped).toBe(true);
    expect(seen.outlines).toHaveLength(2);
    expect(seen.outlines[0]!.signal?.aborted).toBe(true);
    expect(seen.outlines[1]!.prompt).not.toContain("in Firestore");
    expect(seen.outlines[1]!.prompt).toContain("we switched to Postgres");
  });

  it("a document with no revision cue starts no early outline", async () => {
    const { runtime, seen } = racing([]);
    await visualizeWithAI(`## Storage

We store every workspace in Postgres. Attachments stay as blobs.

## AI access

Users bring their own AI. The app never ships a model key.
`, runtime);
    expect(seen.overlapped).toBeUndefined();
    expect(seen.outlines).toHaveLength(1);
  });
});

