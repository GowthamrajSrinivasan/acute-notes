/**
 * #20 Phase C on the router path (the web default, no local model): "Ask AI to decide" asks the same AI step as with the local model
 * (`relatePlacement.ts` `placeByAI`), over the router's top cards instead of the descent's, and its answer becomes the dialog's
 * candidates through the same code (`semanticRoute.ts` `withOption`) — so the web and the desktop app answer the same way: the
 * card and the edit (a changed item, an item after another, a table row or cell, "already says it", a new card), preselected and
 * never applied by itself.
 *
 * The cards' items are read from the canvas with the always-available hashed embedder (`SemanticIndex.sync` only hashes: no
 * model, no download, no embedding). Null when there is nothing to ask, the call fails, or the answer isn't a placement of what
 * was shown: the dialog then falls back to `route_content`, as before.
 */
import { labelsByContainer, objectContent } from "@/ai/reconcile/objects";
import type { AIRuntime } from "@/ai/runtime";
import type { SceneElement } from "@/domain/canvas/adapter";
import { isLocked } from "@/domain/canvas/lock";
import type { DocumentRecord } from "@/domain/types";
import type { Placement } from "./descent";
import { hashedProvider } from "./embeddingProvider";
import { placeByAI } from "./relatePlacement";
import type { RouteResult } from "./router";
import { SemanticIndex } from "./semanticIndex";
import { withOption } from "./semanticRoute";
import type { RefinedRoute } from "./task";

export async function routeWithAI(input: {
  result: RouteResult;
  text: string;
  scene: readonly SceneElement[];
  getDocument: (id: string) => DocumentRecord | null | undefined;
  runtime: AIRuntime;
  signal?: AbortSignal;
}): Promise<RefinedRoute | null> {
  const { result, text, scene, getDocument } = input;
  const items = new SemanticIndex(hashedProvider);
  items.sync(scene, getDocument);
  const sections = items.sections(scene);
  const ranked = result.candidates.map((c) => c.id).filter((id) => items.index.card(id));
  if (!ranked.length) return null;
  // The router's answer as a descent placement: its cards in its order, with its routing scores.
  const routerPlacement: Placement = {
    action: result.decision === "NEW" ? "new_block" : "append",
    card: ranked[0]!,
    section: items.index.card(ranked[0]!)?.section ?? null,
    near: null,
    item: null,
    column: null,
    relation: null,
    routing: result.candidates[0]?.routing ?? 0,
    update: 0,
    ranked,
    scores: result.candidates.map((c) => ({ card: c.id, routing: c.routing })),
    options: [],
    steps: [],
  };
  const byAI = await placeByAI(input.runtime, text, routerPlacement, items.index, sections, { signal: input.signal });
  if (!byAI) return null;
  const p = byAI.placement;
  const why = byAI.evidence ? `AI: “${byAI.evidence}”` : "AI";
  if (!p.card) {
    const section = p.section ? sections.find((s) => s.id === p.section)?.name : undefined;
    return { ...result, decision: "NEW", reason: section ? `AI: a new card in “${section}”` : "AI: it fits no section — a new card", model: { decision: "new", targets: [], reason: why } };
  }
  const base = result.candidates.find((c) => c.id === p.card);
  const el = scene.find((e) => e.id === p.card && !e.isDeleted);
  const cardItems = items.index.card(p.card);
  if (!base || !el || !cardItems || !p.options[0]) return null;
  const lockedFrames = new Set(scene.flatMap((e) => (!e.isDeleted && e.type === "frame" && isLocked(e) ? [e.id] : [])));
  const locked = isLocked(el) || (!!el.frameId && lockedFrames.has(el.frameId));
  const withAI = { ...base, evidence: [...base.evidence, why] };
  const chosen = locked ? { ...withAI, evidence: [...withAI.evidence, "locked: a new card goes beside it"] } : withOption(withAI, p.options[0], cardItems, objectContent(el, labelsByContainer(scene), getDocument), text);
  return {
    ...result,
    decision: "route",
    reason: `AI: ${chosen.descriptor.title}`,
    candidates: [chosen, ...result.candidates.filter((c) => c.id !== p.card)],
    model: { decision: "route", targets: [p.card], reason: why },
  };
}
