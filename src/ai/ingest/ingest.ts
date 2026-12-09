/**
 * Content ingest: the one entry point for turning new text into a reviewable change set on the open canvas, for every caller.
 * The Visualize dialog and the MCP tools both come here, so they share the same outline, plan, analysis, merge and update
 * pipeline, the same decision model (Jev) for filing passages under existing topics, and the same guarantees:
 *
 * - `new`    the text becomes new notes (`visualizeContent`);
 * - `update` the text is an edited version of a source already on the canvas (`updateFromNewContent`): objects are
 *            reconciled by key, nothing is removed without the user's review;
 * - `merge`  the text is filed under an existing source's topics (`mergeIntoSource`): passages already there are left out
 *            (repeats), the rest is added, never removed or restated (`appendOnly`); `economy` keeps new text word for word.
 *
 * Nothing here touches React, Excalidraw or the review UI. What a caller must supply is behind `IngestPorts`: the AI
 * runtime, the content-source store, the canvas's render context, and one source's objects on the canvas. The result is a
 * change set, never a write: `prepareProposal` splits a large one into reviewable sections, and the caller proposes it
 * (the dialog to its review bar, the MCP tools through `proposeChangeSet`).
 */
import { currentUpdatePolicy, type UpdatePolicy } from "@/ai/reconcile/updatePolicy";
import type { ChangeSet } from "@/ai/changes/changeSet";
import type { NoteModel } from "@/ai/fidelity/contracts";
import { splitIntoSectionParts } from "@/ai/changes/sectionParts";
import { loadLatest } from "@/ai/content/sources";
import { mergeIntoSource, type MergeInput } from "@/ai/merge/merge";
import type { ExistingObject } from "@/ai/reconcile/classify";
import { existingConnections, existingObjects } from "@/ai/reconcile/existing";
import { updateFromNewContent, type UpdateInput } from "@/ai/reconcile/update";
import { assembleImpact, MAX_IMPACT, scanImpact, withImpact } from "@/ai/reconcile/impact";
import { checkByMeaning } from "@/ai/reconcile/impactMeaning";
import { checkByRelate, relateNotice } from "@/ai/reconcile/relateOffers";
import { resolveUnclear, unclearNotice } from "@/ai/reconcile/unclearChange";
import { withTakeaways } from "@/ai/reconcile/takeaways";
import type { EmbeddingProvider } from "@/ai/router/embeddingProvider";
import { semanticEmbedder } from "@/ai/router/routeEmbedding";
import type { AIRuntime } from "@/ai/runtime";
import type { ParseMarkdown } from "@/ai/renderer/mapNode";
import type { RenderContext } from "@/ai/renderer/render";
import { visualizeContent } from "@/ai/visualize/visualize";
import type { VisualizeProgress } from "@/ai/visualize/types";
import type { VisualTemplate } from "@/ai/visual-plan/types";
import type { SceneElement } from "@/domain/canvas/adapter";
import { newId } from "@/domain/ids";
import type { DocumentRecord, NoteMode } from "@/domain/types";
import type { ContentSourceRepository } from "@/persistence/repositories/types";

/** The content source isn't on this device (e.g. the objects came in a workspace import). */
export class SourceUnavailableError extends Error {
  override name = "SourceUnavailableError";
  constructor() {
    super("The original content for these objects isn't on this device, so it can't be compared. Use Visualize to start again.");
  }
}

/** What one source has on the canvas. */
export interface SourceObjects {
  existing: ExistingObject[];
  connections: NonNullable<UpdateInput["connections"]>;
}

/** What a caller supplies. */
export interface IngestPorts {
  runtime: AIRuntime;
  contentSources: ContentSourceRepository;
  /** Placement input from the live canvas (existing boxes, viewport, selection anchor). */
  renderContext(): RenderContext;
  /** One source's objects and connectors on the canvas (`sceneSourceObjects` reads them from the live scene). */
  sourceObjects(sourceId: string): SourceObjects;
  /**
   * The whole canvas, for impact discovery (Stage 3): cards elsewhere that repeat a fact an update changes. Absent, an
   * update proposes the source's own cards only.
   */
  scene?(): { elements: readonly SceneElement[]; getDocument: (id: string) => DocumentRecord | null | undefined };
}

/** `sourceObjects` for a live scene: the elements in z-order and a way to read a block's or page's document. */
export function sceneSourceObjects(elements: () => readonly SceneElement[], getDocument: (id: string) => DocumentRecord | null | undefined): IngestPorts["sourceObjects"] {
  return (sourceId) => {
    const scene = elements();
    return { existing: existingObjects(scene, getDocument, sourceId), connections: existingConnections(scene, sourceId) };
  };
}

export type IngestRequest =
  | {
      mode: "new";
      text: string;
      template?: VisualTemplate;
      forceLocalOnly?: boolean;
      title?: string;
      /** This run's note model (WP2.8: the dialog's "Keep full detail" choice, shown from R1). Omitted: `FIDELITY_CONFIG.noteModel`. */
      noteModel?: NoteModel;
      /** The canvas's note-taking mode (note-taking-modes Step 6): "ai" draws plain flow sections as FlowDiagram cards. Omitted: manual. */
      canvasNoteMode?: NoteMode;
    }
  | { mode: "update"; sourceId: string; text: string; title?: string; /** Section keys to analyse again with AI from their own text ("Re-visualize"); all others are left as they are. */ regenerate?: readonly string[] }
  | { mode: "merge"; sourceId: string; text: string; economy?: boolean; title?: string };

export interface IngestOptions {
  signal?: AbortSignal;
  onProgress?: (progress: VisualizeProgress) => void;
  /** Markdown parsing for the renderer; the app's default when absent (tests give their own). */
  parseMarkdown?: ParseMarkdown;
  /** How an update or merge treats locked and edited cards (Stage 1e); AI settings → Update behaviour when absent. */
  updatePolicy?: UpdatePolicy;
  /**
   * The embedder impact discovery reads meaning with (#14), or null for word overlap only. When absent: the local model
   * when semantic placement is on and its embedder is calibrated for it (`impactEmbedder`), else word overlap.
   */
  impactEmbedder?: () => Promise<EmbeddingProvider | null>;
  /**
   * #20 Phase A (`reconcile/relateOffers.ts`): the AI check on "Update this too" offers, which drops those about another subject.
   * Runs for notes made with AI when there is an offer; `false` turns it off (default on).
   */
  relateOffers?: boolean;
  /** #20, the "unclear change" step (`reconcile/unclearChange.ts`): an escalated change the rules couldn't place, made a small edit by the model. Default on. */
  unclearChanges?: boolean;
}

/** The local model behind semantic placement, when it is running and calibrated for same-claim checks (#14); else null. Never throws. */
export async function impactEmbedder(): Promise<EmbeddingProvider | null> {
  try {
    const provider = semanticEmbedder();
    if ((await provider.ready()).state !== "ready") return null;
    const active = provider.active();
    return active.thresholds.claim ? active : null;
  } catch {
    return null;
  }
}

/**
 * U8 (`reconcile/takeaways.ts`): a section whose takeaway the update changed says the new one on the canvas too — the line
 * under its title and its zoomed-out overview. Unchanged without a scene (the next version's plan still has it).
 */
function withSectionTakeaways(changeSet: ChangeSet | null, previousPlan: unknown, ports: IngestPorts): ChangeSet | null {
  const scene = changeSet ? ports.scene?.() : undefined;
  return changeSet && scene ? withTakeaways(changeSet, previousPlan, scene) : changeSet;
}

/**
 * #20, the "unclear change" step (`reconcile/unclearChange.ts`): for notes made with AI, an escalated change the wording rules couldn't
 * place ("too little of the claim is kept") is made a small edit to the card's own words when the model's edit is exact; otherwise, and
 * on any failure, the escalation stands. Unchanged without a scene.
 */
async function unclear(changeSet: ChangeSet | null, ports: IngestPorts, options: IngestOptions): Promise<{ changeSet: ChangeSet | null; notices: string[] }> {
  if (!changeSet || options.unclearChanges === false || changeSet.contentSource?.tier !== "ai" || !changeSet.conflicts?.some((c) => c.escalation?.intent === "UNCLEAR")) return { changeSet, notices: [] };
  const scene = ports.scene?.();
  if (!scene) return { changeSet, notices: [] };
  const out = await resolveUnclear(changeSet, ports.runtime, scene, { signal: options.signal });
  const notice = unclearNotice(out.resolved);
  return { changeSet: out.set, notices: notice ? [notice] : [] };
}

/**
 * Stage 3, for an update or a merge: the facts the set changes, where else the canvas says them — offered as decisions, never
 * applied by "Accept all". Found by word overlap (`scanImpact`); read for meaning too when the local model is running (#14);
 * and, for notes made with AI, each offer checked by the model (#20 Phase A), which drops those about another subject and says
 * so in a notice. Unchanged when the set is empty, the caller gives no scene, or AI settings → "Suggest updates elsewhere" is off.
 */
async function elsewhere(changeSet: ChangeSet | null, sourceId: string, previousText: string, ports: IngestPorts, policy: UpdatePolicy, options: IngestOptions): Promise<Elsewhere> {
  const scene = changeSet && policy.suggestElsewhere !== false ? ports.scene?.() : undefined;
  if (!changeSet || !scene) return NOTHING_ELSEWHERE;
  // U9: the source's own text change is a changed fact too, even where a card couldn't take it cleanly.
  const sourceText = changeSet.contentSource?.text !== undefined ? { before: previousText, after: changeSet.contentSource.text } : undefined;
  const { claims, cards: scanned } = scanImpact({ set: changeSet, sourceId, ...scene, preserveLockedSections: policy.preserveLockedSections, ...(sourceText ? { sourceText } : {}) });
  let cards = scanned;
  if (claims.length && cards.length) {
    const embedder = await (options.impactEmbedder ?? impactEmbedder)();
    if (embedder) cards = await checkByMeaning(claims, cards, embedder);
  }
  const notices: string[] = [];
  if (options.relateOffers !== false && changeSet.contentSource?.tier === "ai" && cards.some((c) => !c.locked && c.restates.length)) {
    const outcome = await checkByRelate(cards, ports.runtime, { signal: options.signal });
    cards = outcome.cards;
    const notice = relateNotice(outcome);
    if (notice) notices.push(notice);
  }
  const impact = assembleImpact(claims, cards, MAX_IMPACT);
  return { apply: (set) => (set ? withImpact(set, impact) : set), notices };
}

/**
 * What `elsewhere` found: the offers, added to a set with `apply` (`withImpact`, which only appends), and its notices. Kept apart from
 * the set it read so it can run alongside `unclear` (performance audit 2026-12-09): `scanImpact` reads the set's changes and its
 * conflicts' targets, which `resolveUnclear` never changes (it rewrites a conflict's proposed content and escalation only), so the offers
 * are the same either way, and are appended after the unclear step's conflicts as before.
 */
interface Elsewhere {
  apply: (set: ChangeSet | null) => ChangeSet | null;
  notices: string[];
}
const NOTHING_ELSEWHERE: Elsewhere = { apply: (set) => set, notices: [] };

export interface IngestResult {
  /** Null when the canvas already matches the content: nothing to propose. */
  changeSet: ChangeSet | null;
  /** What the user should be told once (where AI fell short, repeats left out, a split kept, economy cards). */
  notices: string[];
  /**
   * Merge only: what the new content and the notes disagree about. None of it is filed as fact: each is shown on the canvas as a "Needs your call"
   * choice and waits for the user to pick an option (the review says so). Empty when nothing conflicts.
   */
  choices: string[];
}

/** The per-import "plain cards, no AI" option as the merge reads it: absent unless chosen, so the default merge is untouched. */
export const withEconomy = <T extends MergeInput>(input: T, economy: boolean): T => (economy ? { ...input, economy: true } : input);

/** A source's latest version and its objects on this canvas, as an update (or a merge) into it needs them. */
export async function sourceInput(ports: IngestPorts, sourceId: string, text: string, title: string): Promise<UpdateInput> {
  const latest = await loadLatest(ports.contentSources, sourceId);
  if (!latest) throw new SourceUnavailableError();
  const { existing, connections } = ports.sourceObjects(sourceId);
  const context = ports.renderContext();
  // New objects are placed beside the ones this source already has.
  const boxes = existing.flatMap((o) => (o.box ? [o.box] : []));
  const anchor = boxes.length
    ? {
        x: Math.min(...boxes.map((b) => b.x)),
        y: Math.min(...boxes.map((b) => b.y)),
        width: Math.max(...boxes.map((b) => b.x + b.width)) - Math.min(...boxes.map((b) => b.x)),
        height: Math.max(...boxes.map((b) => b.y + b.height)) - Math.min(...boxes.map((b) => b.y)),
      }
    : context.anchor;
  return { source: latest.source, previous: latest.version, text, existing, connections, operationId: newId("op"), title, context: { ...context, ...(anchor ? { anchor } : {}) } };
}

export async function ingestContent(request: IngestRequest, ports: IngestPorts, options: IngestOptions = {}): Promise<IngestResult> {
  const { signal, onProgress, parseMarkdown } = options;
  const policy = options.updatePolicy ?? currentUpdatePolicy();
  const passed = { signal, onProgress, ...(parseMarkdown ? { parseMarkdown } : {}), preserveLockedSections: policy.preserveLockedSections, preserveEditedCards: policy.preserveEditedCards };
  if (request.mode === "update") {
    const input = await sourceInput(ports, request.sourceId, request.text, request.title ?? "Update from new content");
    const result = await updateFromNewContent(input, ports.runtime, request.regenerate?.length ? { ...passed, regenerate: request.regenerate } : passed);
    // A regenerated section's takeaway: only its own sections, so "Re-visualize" on a selection gets it too.
    const own = withSectionTakeaways(result.changeSet, input.previous.plan, ports);
    // Not for "Re-visualize" on a selection, which must touch only its own sections. The two steps run at the same time (`Elsewhere`).
    const [placed, found] = await Promise.all([
      unclear(own, ports, options),
      request.regenerate?.length ? NOTHING_ELSEWHERE : elsewhere(own, request.sourceId, input.previous.text, ports, policy, options),
    ]);
    return { changeSet: found.apply(placed.changeSet), notices: [...result.notices, ...placed.notices, ...found.notices], choices: [] };
  }
  if (request.mode === "merge") {
    const input = withEconomy(await sourceInput(ports, request.sourceId, request.text, request.title ?? "Merge into existing notes"), !!request.economy);
    const result = await mergeIntoSource(input, ports.runtime, passed);
    // A merge updates the notes in place (§17.6): a statement it revises is a changed fact like any update's.
    const own = withSectionTakeaways(result.changeSet, input.previous.plan, ports);
    // The two steps run at the same time (`Elsewhere`).
    const [placed, found] = await Promise.all([unclear(own, ports, options), elsewhere(own, request.sourceId, input.previous.text, ports, policy, options)]);
    return { changeSet: found.apply(placed.changeSet), notices: [...result.notices, ...placed.notices, ...found.notices], choices: [...(result.report?.choices ?? [])] };
  }
  const result = await visualizeContent(
    {
      text: request.text,
      template: request.template,
      forceLocalOnly: request.forceLocalOnly ?? false,
      ...(request.noteModel ? { noteModel: request.noteModel } : {}),
      ...(request.canvasNoteMode === "ai" ? { canvasNoteMode: request.canvasNoteMode } : {}),
      operationId: newId("op"),
      title: request.title ?? "Visualize",
      context: ports.renderContext(),
    },
    ports.runtime,
    passed,
  );
  return { changeSet: result.changeSet, notices: result.notices, choices: [] };
}

/**
 * A long document can create more objects than one review holds: it is reviewed section by section (never truncated). Returns what to
 * propose, and the notices with the one that says so.
 */
export function prepareProposal(changeSet: ChangeSet, notices: readonly string[]): { proposal: ChangeSet; notices: string[] } {
  const proposal = splitIntoSectionParts(changeSet);
  if (proposal.parts && !changeSet.parts) {
    return {
      proposal,
      notices: [
        ...notices,
        `This is a large result (${proposal.changes.length.toLocaleString("en-US")} objects), so it is split into ${proposal.parts.length} sections to review. Accepting only some sections still records the whole content version, so the sections you skip show up as additions on the next update.`,
      ],
    };
  }
  return { proposal, notices: [...notices] };
}
