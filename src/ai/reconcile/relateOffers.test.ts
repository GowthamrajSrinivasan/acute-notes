/**
 * #20 Phase A (relate-offers-proposal-2026-11-29.md): the AI check on "Update this too" offers, with a mock model. Only
 * "different" drops an offer; a failure, a time-out or an unreadable answer keeps every one; batches of 10; and through the
 * ingest service: only for notes made with AI, only when there is an offer, and the review is told.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChangeSet } from "@/ai/changes/changeSet";
import { fingerprintContent } from "@/ai/content/fingerprint";
import { ingestContent, type IngestPorts } from "@/ai/ingest/ingest";
import { registerRevisionTasks } from "@/ai/history/revisions";
import { registerMergeTasks } from "@/ai/merge/assign";
import { AIProviderManager } from "@/ai/providerManager";
import { createMockProvider } from "@/ai/providers/mock/mockProvider";
import { createAIRuntime, type AIRuntime } from "@/ai/runtime";
import { createTaskRegistry } from "@/ai/tasks";
import type { AIRequest, AIResponse } from "@/ai/types";
import { ungroup } from "@/ai/visual-plan/groups";
import type { VisualPlan } from "@/ai/visual-plan/types";
import { registerVisualizeTasks } from "@/ai/visualize/tasks";
import type { SceneElement } from "@/domain/canvas/adapter";
import type { DocumentRecord, RichContent } from "@/domain/types";
import type { ContentSourceRepository } from "@/persistence/repositories/types";
import { accepted, context, firstRun, parse, response, type Accepted } from "@/testUtils/reconcileHarness";
import { assembleImpact, scanImpact, type CardScan } from "./impact";
import { checkByRelate, RELATE_BATCH, registerRelateOffersTask, relateNotice, relationsOf, type RelateInput } from "./relateOffers";
import { updateFromNewContent } from "./update";
import { DEFAULT_UPDATE_POLICY } from "./updatePolicy";

/** Enough prose that the first run is outlined by the model, so the notes are `tier: "ai"`. */
const AI_DOC =
  "## Limits\n\nThe gateway protects the payment providers from bursts of traffic. Retries happen five times. Timeouts last ten seconds, after which the caller is told the request failed.\n\n" +
  "## Owners\n\nThe payments team owns the gateway and is on call for it during business hours.\n";
/** Short and structured: made without AI (`tier: "local"`). */
const LOCAL_DOC = "# Service\n\n## Limits\n\nRetries happen five times. Timeouts last ten seconds.\n\n## Owners\n\nPayments team.\n";
const threeTimes = (doc: string) => doc.replace("Retries happen five times", "Retries happen three times");

/** A model for the notes (outline, section plans) and for the offer check (by a rule on the other card's sentence). */
function model(relate: (item: RelateInput["items"][number]) => string = (it) => (/^(Timeouts|Deploys)/.test(it.sentence) ? "different" : "same")) {
  return (req: AIRequest): AIResponse => {
    if (req.task === "outline_document") return response(JSON.stringify({ sections: [{ id: "s1", label: "Limits", kind: "notes", parts: ["u1"] }, { id: "s2", label: "Owners", kind: "notes", parts: ["u2"] }] }));
    if (req.task === "find_revisions") return response(JSON.stringify({ revisions: [] }));
    if (req.task === "relate_offers") {
      const items = [...req.prompt.matchAll(/^(o\d+)\n {2}The fact was: (.*)\n {2}It is now: (.*)\n {2}The other card says: (.*)$/gm)].map((m) => ({ id: m[1]!, before: m[2]!, after: m[3]!, sentence: m[4]! }));
      return response(JSON.stringify({ relations: items.map((it) => ({ id: it.id, relation: relate(it), subject: it.sentence.split(" ")[0] })) }));
    }
    const body = req.prompt.split("Content to visualize:\n\n")[1] ?? req.prompt;
    return response(JSON.stringify({ version: 1, template: "sectioned", nodes: [{ id: "n1", type: "text", content: { markdown: body.trim() } }], relationships: [], metadata: { takeaway: "Gateway limits." } }));
  };
}

function runtimeFor(respond: (req: AIRequest) => AIResponse) {
  const manager = new AIProviderManager();
  const registry = createTaskRegistry();
  registerVisualizeTasks(registry);
  registerMergeTasks(registry);
  registerRevisionTasks(registry);
  registerRelateOffersTask(registry);
  const spy = vi.fn(respond);
  manager.registerProvider(createMockProvider({ id: "mock", respond: spy }));
  manager.setPrimary("mock");
  const calls = (task: string) => spy.mock.calls.map((c) => c[0] as AIRequest).filter((r) => r.task === task);
  return { runtime: createAIRuntime({ manager, registry }), calls };
}

const para = (content: string): RichContent => [{ id: "blk", type: "paragraph", props: {}, content }] as RichContent;

/** A first run, accepted, each text card's content as the writer drew it (so an update patches it in place). */
async function notes(doc: string): Promise<Accepted> {
  const set = await firstRun(doc, runtimeFor(model()).runtime);
  const a = accepted(set);
  const plan = ungroup(set.contentSource!.plan as VisualPlan);
  for (const o of a.existing) {
    const n = plan.nodes.find((x) => x.stableKey === o.stableNodeKey);
    if (n?.type !== "text") continue;
    const content = parse(n.content.markdown) as RichContent;
    expect(fingerprintContent(content)).toBe(o.baseline);
    o.rich = { content };
  }
  return a;
}

/** The canvas: the source's own cards (stamped as the writer does) and the user's own, in known words. */
class Scene {
  readonly elements: SceneElement[] = [];
  readonly docs = new Map<string, DocumentRecord>();
  constructor(a: Accepted) {
    for (const o of a.existing) {
      if (o.rich) this.add(o.objectId, o.rich.content, { createdBy: "ai", contentSourceId: a.source.id, contentSourceVersion: 1, stableNodeKey: o.stableNodeKey, contentFingerprint: o.baseline });
    }
  }
  card(id: string, text: string): this {
    return this.add(id, para(text));
  }
  private add(id: string, content: RichContent, ai?: Record<string, unknown>): this {
    this.docs.set(`doc_${id}`, { id: `doc_${id}`, workspaceId: "ws", kind: "block", title: "", snapshot: content, createdAt: 1, updatedAt: 1, ...(ai ? { metadata: { ai } } : {}) } as DocumentRecord);
    this.elements.push({ id, type: "embeddable", x: 0, y: this.elements.length * 120, width: 300, height: 100, isDeleted: false, customData: { acute: { kind: "rich-block", blockType: "text", documentId: `doc_${id}` } } } as unknown as SceneElement);
    return this;
  }
  getDocument = (id: string) => this.docs.get(id) ?? null;
}

const scene = (a: Accepted) =>
  new Scene(a)
    .card("u_same", "Our worker retries five times before giving up.")
    .card("u_timeouts", "Timeouts happen five times before an alert.")
    .card("u_deploys", "Deploys happen five times a week.");

function portsFor(a: Accepted, s: Scene, runtime: AIRuntime): IngestPorts {
  const repo: ContentSourceRepository = {
    get: async (id) => (id === a.source.id ? a.source : null),
    getVersion: async (id, version) => (id === a.source.id && version === a.previous.version ? a.previous : null),
    append: async () => undefined,
    listByCanvas: async () => [a.source],
    delete: async () => undefined,
  };
  return { runtime, contentSources: repo, renderContext: () => context, sourceObjects: () => ({ existing: a.existing, connections: [] }), scene: () => ({ elements: s.elements, getDocument: s.getDocument }) };
}

const offered = (set: ChangeSet | null) => (set?.conflicts ?? []).filter((c) => c.impact).map((c) => c.target).sort();
const targets = (cards: readonly CardScan[]) => assembleImpact([], cards, 20).conflicts.map((c) => c.target).sort();

afterEach(() => vi.restoreAllMocks());

describe("#20 — the offer check's answer", () => {
  it("reads each known id; an unknown id is ignored and an unreadable relation is unsure", () => {
    const input: RelateInput = { items: ["o1", "o2", "o3"].map((id) => ({ id, before: "b", after: "a", sentence: "s" })) };
    const r = relationsOf({ relations: [{ id: "o1", relation: "same", subject: "worker" }, { id: "o2", relation: "maybe" }, { id: "o9", relation: "different" }, { id: "o1", relation: "different" }] }, input);
    expect([...r]).toEqual([
      ["o1", { relation: "same", subject: "worker" }],
      ["o2", { relation: "unsure", subject: "" }],
    ]);
    expect(relationsOf("nonsense", input).size).toBe(0);
  });

  it("the notice says how many were checked and left out; none left out, no notice", () => {
    expect(relateNotice({ checked: 3, dropped: 1 })).toBe("AI checked 3 cards elsewhere: 1 is about something else, so it isn't offered (it's listed as related).");
    expect(relateNotice({ checked: 2, dropped: 2 })).toBe("AI checked 2 cards elsewhere: 2 are about something else, so they aren't offered (they're listed as related).");
    expect(relateNotice({ checked: 3, dropped: 0 })).toBeNull();
  });
});

describe("#20 — the offer check on a scan", () => {
  async function scanned() {
    const a = await notes(LOCAL_DOC);
    const r = await updateFromNewContent({ ...a, text: threeTimes(LOCAL_DOC), operationId: "op_2", title: "Update from new content", context }, runtimeFor(model()).runtime, { parseMarkdown: parse });
    const s = scene(a);
    return scanImpact({ set: r.changeSet!, sourceId: a.source.id, elements: s.elements, getDocument: s.getDocument });
  }

  it("word overlap offers all three; the check drops the two about something else, in one call", async () => {
    const { cards } = await scanned();
    expect(targets(cards)).toEqual(["u_deploys", "u_same", "u_timeouts"]);
    const { runtime, calls } = runtimeFor(model());
    const out = await checkByRelate(cards, runtime);
    expect(out).toMatchObject({ checked: 3, dropped: 2, failed: false });
    expect(targets(out.cards)).toEqual(["u_same"]);
    expect(calls("relate_offers")).toHaveLength(1);
    // The prompt carries the fact before and after and the other card's sentence, nothing else of the card.
    expect(calls("relate_offers")[0]!.prompt).toContain("The fact was: Retries happen five times.\n  It is now: Retries happen three times.\n  The other card says: Our worker retries five times before giving up.");
  }, 30_000);

  it("unsure keeps an offer, as same does; only different drops", async () => {
    const { cards } = await scanned();
    const out = await checkByRelate(cards, runtimeFor(model(() => "unsure")).runtime);
    expect(out).toMatchObject({ checked: 3, dropped: 0 });
    expect(targets(out.cards)).toEqual(["u_deploys", "u_same", "u_timeouts"]);
  }, 30_000);

  it("a failure, a time-out or an unreadable reply keeps every offer", async () => {
    const { cards } = await scanned();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const failing = runtimeFor((req) => {
      if (req.task === "relate_offers") throw new Error("503");
      return model()(req);
    });
    expect(await checkByRelate(cards, failing.runtime)).toMatchObject({ failed: true, dropped: 0 });
    const hanging = { run: () => new Promise(() => undefined) } as unknown as AIRuntime;
    const slow = await checkByRelate(cards, hanging, { budgetMs: 20 });
    expect(slow).toMatchObject({ failed: true, dropped: 0 });
    expect(slow.cards).toEqual(cards);
    const garbled = runtimeFor((req) => (req.task === "relate_offers" ? response(JSON.stringify({ relations: [{ id: "x", relation: "different" }] })) : model()(req)));
    expect(await checkByRelate(cards, garbled.runtime)).toMatchObject({ failed: false, checked: 0, dropped: 0 });
    expect(warn).toHaveBeenCalled();
  }, 30_000);

  it("a cancelled update stops; offers go in batches of 10", async () => {
    const { cards } = await scanned();
    const controller = new AbortController();
    controller.abort();
    await expect(checkByRelate(cards, runtimeFor(model()).runtime, { signal: controller.signal })).rejects.toThrow();

    const offer = cards.find((c) => c.restates.length)!;
    const many = Array.from({ length: 12 }, (_, i) => ({ ...offer, el: { ...offer.el, id: `m${i}` } }) as CardScan);
    const batched = runtimeFor(model(() => "same"));
    expect((await checkByRelate(many, batched.runtime)).checked).toBe(12);
    expect(batched.calls("relate_offers").map((c) => [...c.prompt.matchAll(/^o\d+$/gm)].length)).toEqual([RELATE_BATCH, 2]);
  }, 30_000);
});

describe("#20 — through the ingest service", () => {
  it("notes made with AI: the offers about something else are dropped and the review says so", async () => {
    const a = await notes(AI_DOC);
    expect(a.source.tier).toBe("ai");
    const { runtime, calls } = runtimeFor(model());
    const r = await ingestContent({ mode: "update", sourceId: a.source.id, text: threeTimes(AI_DOC) }, portsFor(a, scene(a), runtime), { parseMarkdown: parse, updatePolicy: DEFAULT_UPDATE_POLICY, impactEmbedder: async () => null });
    expect(offered(r.changeSet)).toEqual(["u_same"]);
    expect(r.notices).toContain("AI checked 3 cards elsewhere: 2 are about something else, so they aren't offered (they're listed as related).");
    // Not hidden: each dropped card is listed as related, with what the AI says it is about.
    const related = Object.fromEntries((r.changeSet!.related ?? []).map((x) => [x.target, x.reason]));
    expect(related.u_timeouts).toBe("AI says it is about “Timeouts”, not “Retries happen five times.” — not offered; check it");
    expect(related.u_deploys).toMatch(/^AI says it is about “Deploys”/);
    expect(calls("relate_offers")).toHaveLength(1);
  }, 30_000);

  it("switched off, no offer, or the setting off: no call", async () => {
    const a = await notes(AI_DOC);
    const run = (s: Scene, extra: object) => {
      const r = runtimeFor(model());
      return ingestContent({ mode: "update", sourceId: a.source.id, text: threeTimes(AI_DOC) }, portsFor(a, s, r.runtime), { parseMarkdown: parse, updatePolicy: DEFAULT_UPDATE_POLICY, impactEmbedder: async () => null, ...extra }).then((out) => ({ out, calls: r.calls("relate_offers").length }));
    };
    const off = await run(scene(a), { relateOffers: false });
    expect(offered(off.out.changeSet)).toEqual(["u_deploys", "u_same", "u_timeouts"]);
    expect(off.calls).toBe(0);
    expect((await run(new Scene(a).card("u_other", "The office has a kitchen."), {})).calls).toBe(0);
    expect((await run(scene(a), { updatePolicy: { ...DEFAULT_UPDATE_POLICY, suggestElsewhere: false } })).calls).toBe(0);
  }, 60_000);

  it("notes made without AI: no call, the offers stand as word overlap found them", async () => {
    const a = await notes(LOCAL_DOC);
    expect(a.source.tier).toBe("local");
    const { runtime, calls } = runtimeFor(model());
    const r = await ingestContent({ mode: "update", sourceId: a.source.id, text: threeTimes(LOCAL_DOC) }, portsFor(a, scene(a), runtime), { parseMarkdown: parse, updatePolicy: DEFAULT_UPDATE_POLICY, impactEmbedder: async () => null });
    expect(calls("relate_offers")).toHaveLength(0);
    expect(offered(r.changeSet)).toEqual(["u_deploys", "u_same", "u_timeouts"]);
  }, 30_000);
});
