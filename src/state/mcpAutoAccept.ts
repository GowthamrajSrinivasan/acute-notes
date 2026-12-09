"use client";

/**
 * "Auto-accept agent changes" for a workspace's MCP clients (⋮ → MCP access). On by default, so a local agent's additions
 * don't each wait for a click: a proposal that only adds, moves, connects, groups or updates a project node's status is
 * written as it arrives, as its own undo step, and logged with its inverse in the agent log. What `workspaceAutoAcceptable`
 * (`ai/changes/agentState.ts`) holds back — removals, reverts, rewrites of existing content, constraints, enforced
 * decisions, conflicts, choices for the user — and the tools in `ALWAYS_REVIEWED_TOOLS` still wait for review, and a
 * remote client (secret URL, OAuth, a tunnel, the hosted app) never auto-accepts (`McpBridgeHost` leaves it out of the
 * remote session's policy, and `proposeChangeSet` checks again).
 *
 * Only the user changes it, from the MCP access dialog or the review bar's notice: no MCP code imports the setter (the
 * repo-map guard test checks). Per device, in the local `meta` store; stores the workspaces the user turned it OFF for, so
 * a new workspace starts on. Read on every tool call, so a change applies at once to connected clients. Until the stored
 * choice has loaded, `getMcpAutoAccept` answers false: nothing is written without review on a guess.
 */
import { useSyncExternalStore } from "react";
import { getPersistence } from "@/persistence";

const KEY = "mcp.autoAccept.off";
let off: Record<string, true> = {};
let loading = false;
let ready = false;
const listeners = new Set<() => void>();

const emit = () => {
  for (const l of listeners) l();
};

/** Starts loading the stored choice (once); `McpBridgeHost` calls it when it starts serving, before any tool call. */
export function loadMcpAutoAccept(): void {
  if (loading || typeof window === "undefined") return;
  loading = true;
  void getPersistence()
    .meta.get<Record<string, true>>(KEY)
    .then((stored) => {
      if (stored) off = { ...stored, ...off };
      ready = true;
      emit();
    })
    .catch((err: unknown) => console.error("[acute-notes] Failed to load the MCP auto-accept setting; agent changes wait for review", err));
}

/** Whether agent changes are auto-accepted in this workspace (for the tools: false until the user's choice has loaded). */
export function getMcpAutoAccept(workspaceId: string): boolean {
  loadMcpAutoAccept();
  return ready && off[workspaceId] !== true;
}

export function setMcpAutoAccept(workspaceId: string, on: boolean): void {
  const next = { ...off };
  if (on) delete next[workspaceId];
  else next[workspaceId] = true;
  off = next;
  emit();
  void getPersistence().meta.set(KEY, off);
}

/** The setting as the dialog shows it (the default, on, until the stored choice has loaded). */
export function useMcpAutoAccept(workspaceId: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      loadMcpAutoAccept();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => off[workspaceId] !== true,
    () => true,
  );
}
