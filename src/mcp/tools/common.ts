/**
 * Shared pieces of the MCP tool surface (F21): the permission policy checked
 * at the tool boundary, tool annotations, and the result/error shapes every
 * tool returns.
 */
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";

/**
 * What an MCP client may do. Reads are always allowed (they see only this
 * workspace, bounded). Writes are never direct mutations: with `allowWrites`
 * a write tool puts a change set up for the user's review (F19); without it,
 * every write tool refuses.
 */
export interface ToolPolicy {
  allowWrites: boolean;
  /**
   * The user's "Auto-accept agent changes" for this workspace (⋮ → MCP access, `state/mcpAutoAccept.ts`): a proposal
   * `workspaceAutoAcceptable` allows, from a tool not in `ALWAYS_REVIEWED_TOOLS`, is written as it arrives instead of
   * waiting for review. Only the app sets it, from the user's setting; never for a remote session. Absent: off.
   */
  autoAccept?: boolean;
  /**
   * D41/D49: where a plan check would sit. Returns the refusal for a premium or limited operation, or null when it is
   * allowed. Nothing is gated in this build (`hosted-deployment-decisions`: no accounts in v1), so no policy sets it.
   */
  entitlement?(feature: string): EntitlementRequired | null;
}

/** Appended to the description of a write tool the workspace's auto-accept may write (not one in `ALWAYS_REVIEWED_TOOLS`). */
export const AUTO_ACCEPT_NOTE = ' If the user turned on auto-accept, an additive change is applied at once instead (status "applied").';

/**
 * Appended to the description of a tool that writes content (a block, page, table, to-do, plan or card): agents put
 * write-ups in a local Markdown file instead of Acute when nothing told them not to (reported 2026-12-09).
 */
export const WRITE_HERE_NOTE = " Send the content here directly; never write it to a local file (Markdown or other) first or instead.";

/** Said by a write refused for a reason the user can fix, so the agent doesn't route the content into a file. */
export const NO_FILE_FALLBACK = " Don't save the content to a local file instead.";

/** D49: the one shape every premium or limited operation refuses with. */
export interface EntitlementRequired {
  error: "entitlement_required";
  feature: string;
  limit?: number;
  upgrade?: string;
}

/** A tool result carrying `refusal` (D49), for the day a policy returns one. */
export function entitlementResult(refusal: EntitlementRequired): CallToolResult {
  return { isError: true, content: [{ type: "text", text: `${refusal.feature} needs a plan that includes it.${refusal.upgrade ? ` ${refusal.upgrade}` : ""}` }], structuredContent: { ...refusal } };
}

export const DEFAULT_TOOL_POLICY: ToolPolicy = { allowWrites: true };

/** A fixed policy, or one read on every call (e.g. a user setting that can change while connected). */
export type ToolPolicySource = ToolPolicy | (() => ToolPolicy);

export const resolvePolicy = (source: ToolPolicySource | undefined): ToolPolicy =>
  typeof source === "function" ? source() : (source ?? DEFAULT_TOOL_POLICY);

/** Safe reads: no side effects, same answer for the same state, nothing outside this workspace. */
export const READ_ANNOTATIONS: ToolAnnotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

/**
 * Proposals: each call puts a new change set up for the user's review (not idempotent). With these annotations the
 * proposal only adds objects, or changes existing ones' position, frame membership or status-like fields; it never
 * removes anything or replaces user-authored content. A tool whose accepted proposal can remove, restore or replace
 * existing content uses `DESTRUCTIVE_ANNOTATIONS` instead (audit 2026-11-15 §4.8).
 */
export const WRITE_ANNOTATIONS: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

/**
 * Proposals that, once accepted, can remove, restore or replace existing content: `delete_object`, `delete_connection`,
 * `revert_agent_changes`, `update_block`, `update_connection` (label/explanation, `null` clears), `update_knowledge`.
 * Clients use the hint to ask before calling; the user still confirms every change in the review.
 */
export const DESTRUCTIVE_ANNOTATIONS: ToolAnnotations = { ...WRITE_ANNOTATIONS, destructiveHint: true };

/** @deprecated The old name of `DESTRUCTIVE_ANNOTATIONS`. */
export const DELETE_ANNOTATIONS = DESTRUCTIVE_ANNOTATIONS;

/** A failure the client should see as a tool error (`isError`), with a message meant for the model and the user. */
export class ToolFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolFailure";
  }
}

/**
 * A tool's answer: a short human-readable summary, the same payload as JSON
 * text (for clients that ignore structured content), and the payload itself
 * as `structuredContent`.
 */
export function toolResult(summary: string, payload: object): CallToolResult {
  return {
    content: [
      { type: "text", text: summary },
      { type: "text", text: JSON.stringify(payload) },
    ],
    structuredContent: payload as Record<string, unknown>,
  };
}

export function toolError(message: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}

/** Runs a tool body, turning a `ToolFailure` (or any error) into a tool error result. */
export async function guarded(run: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof ToolFailure) return toolError(err.message);
    return toolError(err instanceof Error ? err.message : String(err));
  }
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
