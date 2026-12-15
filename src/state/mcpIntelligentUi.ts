"use client";

/**
 * Whether MCP clients of a workspace may use the intelligent UI tools — `get_layout_grammar`, `create_layout_card`,
 * `update_layout_card` (note-taking-modes plan §4.3, D6). **On by default** (owner, 2026-12-15: designed cards are the
 * default way agents make notes); the user can turn it off per workspace in ⋮ → MCP access. Free in this build: the tools
 * make no model call and spend no AI credit (the client's own model composes the layout); the switch is the one place a
 * later plan limit or rate limit attaches (`ToolPolicy.entitlement`, D49).
 *
 * Per device, in the local `meta` store; stores the workspaces the user turned it OFF for, so a new workspace starts on
 * (as `mcpAutoAccept.ts`). Before 2026-12-15 it stored opt-ins under `mcp.intelligentUi`; that key is no longer read, so
 * every workspace starts on once. Read on every tool call, so a change applies at once to connected clients. The tools
 * wait for the stored choice (`mcpIntelligentUiLoaded`) rather than guess before it has loaded.
 */
import { useSyncExternalStore } from "react";
import { getPersistence } from "@/persistence";

const KEY = "mcp.intelligentUi.off";
let off: Record<string, true> = {};
let loaded: Promise<void> | null = null;
const listeners = new Set<() => void>();

const emit = () => {
  for (const l of listeners) l();
};

/**
 * Loads the stored choice (once) and resolves when it has loaded, or failed to (then every workspace counts as on, the
 * default). `McpBridgeHost` starts it when it starts serving, so a tool call rarely waits.
 */
export function mcpIntelligentUiLoaded(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  loaded ??= getPersistence()
    .meta.get<Record<string, true>>(KEY)
    .then((stored) => {
      if (stored) {
        off = { ...stored, ...off };
        emit();
      }
    })
    .catch((err: unknown) => console.error("[acute-notes] Failed to load the MCP intelligent UI setting; it stays on", err));
  return loaded;
}

/** Whether the card tools are allowed in this workspace, as known now (the default, on, until the stored choice loads). */
export function getMcpAllowIntelligentUi(workspaceId: string): boolean {
  void mcpIntelligentUiLoaded();
  return off[workspaceId] !== true;
}

export function setMcpAllowIntelligentUi(workspaceId: string, on: boolean): void {
  const next = { ...off };
  if (on) delete next[workspaceId];
  else next[workspaceId] = true;
  off = next;
  emit();
  void getPersistence().meta.set(KEY, off);
}

export function useMcpAllowIntelligentUi(workspaceId: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      void mcpIntelligentUiLoaded();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => off[workspaceId] !== true,
    () => true,
  );
}
