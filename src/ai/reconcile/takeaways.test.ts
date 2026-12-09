/**
 * U8 (intelligent-update-engine-plan §19.8): a section's takeaway follows the section when an update changes a fact it
 * states — in the stored plan, on the line under the section's title, and in the frame's zoomed-out overview. Offline:
 * the model is answered here.
 */
import { describe, expect, it } from "vitest";
import type { ChangeSet, ProposedChange } from "@/ai/changes/changeSet";
import type { AIRequest } from "@/ai/types";
import type { SceneElement } from "@/domain/canvas/adapter";
import type { DocumentRecord, RichContent } from "@/domain/types";
import { accepted, context, firstRun, parse, response, runtimeWith, type Accepted } from "@/testUtils/reconcileHarness";
import { nextTakeaway, staleTakeaway, takeawaysOf, withTakeaways } from "./takeaways";
import { updateFromNewContent } from "./update";

/** Enough prose (≥ 200 characters to analyse) that the first run is outlined by the model, as real notes are. */
const DOC =
  "## Limits\n\nThe gateway protects the payment providers from bursts of traffic. Retries happen five times. Timeouts last ten seconds, after which the caller is told the request failed.\n\n" +
  "## Owners\n\nThe payments team owns the gateway and is on call for it during business hours.\n";

/** The model: an outline of the two sections, each section's plan with a takeaway that reads its text (as a real one does). */
function model(owners = "Payments own the gateway.") {
  return (req: AIRequest) => {
    if (req.task === "outline_document") return response(JSON.stringify({ summary: "Gateway notes", sections: [{ id: "s1", label: "Limits", kind: "notes", parts: ["u1"] }, { id: "s2", label: "Owners", kind: "notes", parts: ["u2"] }] }));
    if (req.task === "find_revisions") return response(JSON.stringify({ revisions: [] }));
    const body = req.prompt.split("Content to visualize:\n\n")[1] ?? req.prompt;
    const retries = /\bthree\b/.test(body) ? "3" : "5";
    const takeaway = /payments team/i.test(body) && !/Retries/.test(body) ? owners : `Gateway enforces limits: ${retries} retries, 10-second timeout.`;
    return response(JSON.stringify({ version: 1, template: "sectioned", nodes: [{ id: "n1", type: "text", content: { markdown: body.slice(0, 300) } }], relationships: [], metadata: { takeaway } }));
  };
}

const LIMITS_KEY = (plan: unknown) => [...takeawaysOf(plan).keys()].find((k) => k.startsWith("Limits"))!;
const OWNERS_KEY = (plan: unknown) => [...takeawaysOf(plan).keys()].find((k) => k.startsWith("Owners"))!;

async function first(owners?: string): Promise<{ a: Accepted; run: ReturnType<typeof runtimeWith> }> {
  const run = runtimeWith(model(owners));
  const a = accepted(await firstRun(DOC, run.runtime));
  return { a, run };
}
const updateTo = (a: Accepted, text: string, runtime: ReturnType<typeof runtimeWith>["runtime"]) =>
  updateFromNewContent({ ...a, text, operationId: "op_2", title: "Update from new content", context }, runtime, { parseMarkdown: parse });

describe("U8 — which takeaway a section keeps", () => {
  it("stale: it states a number or a word the section no longer says (five and 5 are one number)", () => {
    const before = "Retries happen five times. Timeouts last ten seconds.";
    const after = "Retries happen three times. Timeouts last ten seconds.";
    expect(staleTakeaway("Gateway enforces limits: 5 retries, 10-second timeout.", before, after)).toBe(true);
    expect(staleTakeaway("Retries happen five times before a job fails.", before, after)).toBe(true);
    expect(staleTakeaway("Every limit is a number, so it can be monitored.", before, after)).toBe(false);
    expect(staleTakeaway("Payments own the gateway.", "The payments team owns the gateway.", "The platform team owns the gateway.")).toBe(true);
    expect(staleTakeaway("Payments own the gateway.", "The payments team owns the gateway.", "The payments team owns the gateway and its alerts.")).toBe(false);
  });

  it("the fresh one only replaces a stale one; none stays none", () => {
    const before = "Retries happen five times.";
    const after = "Retries happen three times.";
    expect(nextTakeaway("5 retries", "3 retries", before, after)).toBe("3 retries");
    expect(nextTakeaway("Retries are bounded", "Retries are capped", before, after)).toBe("Retries are bounded");
    expect(nextTakeaway("5 retries", null, before, after)).toBe("5 retries");
    expect(nextTakeaway(undefined, "3 retries", before, after)).toBeUndefined();
  });
});

describe("U8 — through the update", () => {
  it("a regenerated section whose takeaway states the old value stores the model's fresh one; the other section keeps its own", async () => {
    const { a, run } = await first();
    const was = takeawaysOf(a.previous.plan);
    expect(was.get(LIMITS_KEY(a.previous.plan))?.takeaway).toBe("Gateway enforces limits: 5 retries, 10-second timeout.");

    const r = await updateTo(a, DOC.replace("five times", "three times"), run.runtime);
    const now = takeawaysOf(r.changeSet!.contentSource!.plan);
    expect(now.get(LIMITS_KEY(a.previous.plan))?.takeaway).toBe("Gateway enforces limits: 3 retries, 10-second timeout.");
    expect(now.get(OWNERS_KEY(a.previous.plan))?.takeaway).toBe("Payments own the gateway.");
  }, 30_000);

  it("a regenerated section whose takeaway the model only rewords keeps the one it had (no churn)", async () => {
    const { a } = await first();
    // The second run's model words the Owners takeaway differently; the section only grew, so nothing it said is gone.
    const reworded = runtimeWith(model("The payments team runs the gateway."));
    const r = await updateTo(a, DOC.replace("during business hours.", "during business hours, and for its alerts."), reworded.runtime);
    expect(takeawaysOf(r.changeSet!.contentSource!.plan).get(OWNERS_KEY(a.previous.plan))?.takeaway).toBe("Payments own the gateway.");
  }, 30_000);

  /** As a real model answers an update (the U8 live run): the re-plan reply has no takeaway — the update prompt doesn't ask for one. */
  function updateWithoutTakeaway() {
    const base = model();
    return (req: AIRequest) => {
      if (req.task === "generate_section_analysis") {
        const retries = /\bthree\b/.test(req.prompt) ? "3" : "5";
        return response(JSON.stringify({ takeaway: `Retries are capped at ${retries}; timeouts at ten seconds.` }));
      }
      const r = base(req);
      if (req.task !== "generate_visual_plan" || !req.prompt.includes("Current representation")) return r;
      const data = JSON.parse(r.text) as { metadata?: Record<string, unknown> };
      delete data.metadata?.takeaway;
      return response(JSON.stringify(data));
    };
  }

  it("the re-plan reply brings no takeaway and the old one is stale: one small call asks for it, and that one is stored", async () => {
    const { a } = await first();
    const run = runtimeWith(updateWithoutTakeaway());
    const r = await updateTo(a, DOC.replace("five times", "three times"), run.runtime);
    const calls = run.spy.mock.calls.map((c) => c[0] as AIRequest);
    expect(calls.filter((c) => c.task === "generate_visual_plan" && c.prompt.includes("Current representation"))).toHaveLength(1);
    const asked = calls.filter((c) => c.task === "generate_section_analysis");
    expect(asked).toHaveLength(1);
    expect(asked[0]!.prompt).toContain("Retries happen three times");
    expect(takeawaysOf(r.changeSet!.contentSource!.plan).get(LIMITS_KEY(a.previous.plan))?.takeaway).toBe("Retries are capped at 3; timeouts at ten seconds.");
  }, 30_000);

  it("two sections whose takeaways went stale: their two small calls run at the same time (performance audit 2026-12-09)", async () => {
    const { a } = await first();
    const base = updateWithoutTakeaway();
    let release!: () => void;
    const secondStarted = new Promise<boolean>((r) => (release = () => r(true)));
    let asked = 0;
    let overlapped: boolean | undefined;
    const run = runtimeWith(async (req: AIRequest) => {
      if (req.task !== "generate_section_analysis") return base(req);
      asked += 1;
      if (asked === 1) overlapped = await Promise.race([secondStarted, new Promise<boolean>((r) => setTimeout(() => r(false), 2_000))]);
      else release();
      const owners = /platform team/i.test(req.prompt);
      return response(JSON.stringify({ takeaway: owners ? "Platform owns the gateway." : "Retries are capped at 3; timeouts at ten seconds." }));
    });
    const r = await updateTo(a, DOC.replace("five times", "three times").replace("The payments team owns", "The platform team owns"), run.runtime);
    expect(asked).toBe(2);
    expect(overlapped).toBe(true);
    const stored = takeawaysOf(r.changeSet!.contentSource!.plan);
    expect(stored.get(LIMITS_KEY(a.previous.plan))?.takeaway).toBe("Retries are capped at 3; timeouts at ten seconds.");
    expect(stored.get(OWNERS_KEY(a.previous.plan))?.takeaway).toBe("Platform owns the gateway.");
  }, 30_000);

  it("no takeaway in the reply but nothing stale: no call, the takeaway stays", async () => {
    const { a } = await first();
    const run = runtimeWith(updateWithoutTakeaway());
    const r = await updateTo(a, DOC.replace("during business hours.", "during business hours, and for its alerts."), run.runtime);
    expect(run.spy.mock.calls.filter((c) => (c[0] as AIRequest).task === "generate_section_analysis")).toHaveLength(0);
    expect(takeawaysOf(r.changeSet!.contentSource!.plan).get(OWNERS_KEY(a.previous.plan))?.takeaway).toBe("Payments own the gateway.");
  }, 30_000);

  it("the small call fails: the update goes on, the takeaway stays as it was", async () => {
    const { a } = await first();
    const base = updateWithoutTakeaway();
    const run = runtimeWith((req) => (req.task === "generate_section_analysis" ? response("not json") : base(req)));
    const r = await updateTo(a, DOC.replace("five times", "three times"), run.runtime);
    expect(r.changeSet).toBeTruthy();
    expect(takeawaysOf(r.changeSet!.contentSource!.plan).get(LIMITS_KEY(a.previous.plan))?.takeaway).toBe("Gateway enforces limits: 5 retries, 10-second timeout.");
  }, 30_000);
});

// ── On the canvas ───────────────────────────────────────────────────────────────────────────────────────────────────

const para = (text: string, id = "b1"): RichContent => [{ id, type: "paragraph", props: {}, content: text }] as RichContent;

/** The canvas a first run leaves for one section: its frame (with the overview), its keyed title, the takeaway's keyless line, a card. */
function canvasFor(sourceId: string, groupKey: string, takeaway: string, line = takeaway) {
  const docs = new Map<string, DocumentRecord>();
  const elements: SceneElement[] = [];
  const block = (id: string, text: string, frameId: string, link?: Record<string, unknown>) => {
    docs.set(`doc_${id}`, { id: `doc_${id}`, workspaceId: "ws", kind: "block", title: "", snapshot: para(text), createdAt: 1, updatedAt: 1, ...(link ? { metadata: { ai: link } } : {}) } as DocumentRecord);
    elements.push({ id, type: "embeddable", x: 0, y: 0, width: 300, height: 60, isDeleted: false, frameId, customData: { acute: { kind: "rich-block", blockType: "text", documentId: `doc_${id}` } } } as unknown as SceneElement);
  };
  elements.push({ id: "frame1", type: "frame", x: 0, y: 0, width: 800, height: 600, isDeleted: false, customData: { acuteOverview: { title: "Limits", takeaway } } } as unknown as SceneElement);
  block("title1", "Limits", "frame1", { createdBy: "ai", contentSourceId: sourceId, contentSourceVersion: 1, stableNodeKey: groupKey, contentFingerprint: "x" });
  block("line1", line, "frame1");
  block("card1", "Retries happen five times.", "frame1", { createdBy: "ai", contentSourceId: sourceId, contentSourceVersion: 1, stableNodeKey: "Limits#text0", contentFingerprint: "y" });
  return { elements, getDocument: (id: string) => docs.get(id) ?? null };
}

describe("U8 — on the canvas", () => {
  it("the line under the title and the frame's overview say the new takeaway; nothing else is touched", async () => {
    const { a, run } = await first();
    const r = await updateTo(a, DOC.replace("five times", "three times"), run.runtime);
    const key = LIMITS_KEY(a.previous.plan);
    const scene = canvasFor(a.source.id, key, "Gateway enforces limits: 5 retries, 10-second timeout.");
    const set = withTakeaways(r.changeSet!, a.previous.plan, scene);

    const added = set.changes.slice(r.changeSet!.changes.length);
    const line = added.find((c): c is Extract<ProposedChange, { kind: "update_block" }> => c.kind === "update_block")!;
    expect(line.target).toBe("line1");
    expect(line.content).toEqual(para("Gateway enforces limits: 3 retries, 10-second timeout."));
    expect(line.expectedFingerprint).toBeTruthy();
    const frame = set.changes.find((c): c is Extract<ProposedChange, { kind: "update_frame" }> => c.kind === "update_frame" && c.target === "frame1")!;
    expect(frame.overview).toEqual({ title: "Limits", takeaway: "Gateway enforces limits: 3 retries, 10-second timeout." });
    expect(added.filter((c) => "target" in c && c.target === "card1")).toEqual([]);
  }, 30_000);

  it("a line the user edited is left alone (the overview still follows); no change, no scene work, the same set", async () => {
    const { a, run } = await first();
    const r = await updateTo(a, DOC.replace("five times", "three times"), run.runtime);
    const key = LIMITS_KEY(a.previous.plan);
    const edited = withTakeaways(r.changeSet!, a.previous.plan, canvasFor(a.source.id, key, "Gateway enforces limits: 5 retries, 10-second timeout.", "My own summary of the limits."));
    expect(edited.changes.some((c) => c.kind === "update_block" && c.target === "line1")).toBe(false);
    expect(edited.changes.some((c) => c.kind === "update_frame" && c.target === "frame1" && c.overview?.takeaway?.includes("3 retries"))).toBe(true);

    const unchanged: ChangeSet = { ...r.changeSet!, contentSource: { ...r.changeSet!.contentSource!, plan: a.previous.plan } };
    expect(withTakeaways(unchanged, a.previous.plan, canvasFor(a.source.id, key, "x"))).toBe(unchanged);
  }, 30_000);
});
