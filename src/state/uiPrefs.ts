"use client";

/**
 * Per-device UI preferences, persisted in the local `meta` store.
 * Read synchronously through `useUiPref`; changes re-render subscribers only.
 */
import { useSyncExternalStore } from "react";
import { DEFAULT_RESPONSE_STYLE, setResponseStyleSource, type ResponseStyle } from "@/ai/changes/responseStyle";
import { DEFAULT_CLEANUP, type CleanupOptions } from "@/ai/content/cleanup";
import { DEFAULT_UPDATE_POLICY, setUpdatePolicySource, type UpdatePolicy } from "@/ai/reconcile/updatePolicy";
import { isOpenUiCanvasEnabled } from "@/config/openui";
import { BLOCK_FONT_IDS, DEFAULT_BLOCK_FONT, setDefaultFontSource, type BlockFontId } from "@/domain/content/blockStyle";
import { DEFAULT_NOTE_MODE, isNoteMode } from "@/domain/noteMode";
import type { NoteMode } from "@/domain/types";
import { getPersistence } from "@/persistence";

/**
 * How inactive rich blocks are displayed on the canvas:
 * - `compact`: lightweight Acute preview renderer (smallest DOM, fastest)
 * - `editor`: BlockNote's own static HTML + styles, identical to edit mode
 * - `cards`: source-citing AI cards drawn as OpenUI cards, the rest as `compact` (only while `isOpenUiCanvasEnabled`;
 *   otherwise a stored `cards` reads as `compact`, see `blockDisplayOf`)
 */
export type BlockDisplay = "compact" | "editor" | "cards";

/** A stored or requested display, as this build can show it: `cards` falls back to `compact` while the Cards flag is off. */
export function blockDisplayOf(value: unknown, cardsAvailable: boolean = isOpenUiCanvasEnabled()): BlockDisplay {
  if (value === "editor") return "editor";
  if (value === "cards" && cardsAvailable) return "cards";
  return "compact";
}

/**
 * How objects an accepted AI change adds are pointed out on the canvas (a
 * pulsing dot on each): for a few seconds, until the dot is clicked, or not at all.
 */
export type AIChangeMarkers = "timed" | "until_clicked" | "off";

/** What the toolbar's arrow tool draws: Excalidraw's arrow, or a right-angle "architecture" connector Acute routes. */
export type ArrowTool = "excalidraw" | "architecture";

export interface UiPrefs {
  /**
   * How inactive blocks are drawn. The default is Cards while the Cards flag is on (note-taking-modes plan §4.1, D1:
   * development only) and Compact otherwise; a stored choice always wins.
   */
  blockDisplay: BlockDisplay;
  /** The note-taking mode a new canvas gets: the last one picked on this device (note-taking-modes plan, D2). */
  newCanvasNoteMode: NoteMode;
  aiChangeMarkers: AIChangeMarkers;
  /** Width of the docked page side panel (px). */
  pagePanelWidth: number;
  /** Width of the docked Acute Lens panel (px). */
  lensPanelWidth: number;
  /** How AI-generated objects look (AI settings → Response styling). */
  aiStyle: ResponseStyle;
  /** What Visualize strips from pasted AI answers first (AI settings → Clean pasted answers). */
  aiCleanup: CleanupOptions;
  /** How updates from new content treat locked and edited cards (AI settings → Update behaviour). */
  aiUpdate: UpdatePolicy;
  arrowTool: ArrowTool;
  /** The font new text items, cards and AI results get (Settings → Default font). Existing text keeps its font. */
  defaultFont: BlockFontId;
}

const KEY = "ui.prefs";
const DEFAULTS: UiPrefs = {
  blockDisplay: blockDisplayOf("cards"),
  newCanvasNoteMode: DEFAULT_NOTE_MODE,
  aiChangeMarkers: "timed",
  pagePanelWidth: 560,
  lensPanelWidth: 640,
  aiStyle: DEFAULT_RESPONSE_STYLE,
  aiCleanup: DEFAULT_CLEANUP,
  aiUpdate: DEFAULT_UPDATE_POLICY,
  arrowTool: "excalidraw",
  defaultFont: DEFAULT_BLOCK_FONT,
};

let prefs: UiPrefs = DEFAULTS;
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function ensureLoaded() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  void getPersistence()
    .meta.get<Partial<UiPrefs>>(KEY)
    .then((stored) => {
      if (stored) {
        prefs = { ...DEFAULTS, ...stored, blockDisplay: blockDisplayOf(stored.blockDisplay ?? DEFAULTS.blockDisplay), newCanvasNoteMode: isNoteMode(stored.newCanvasNoteMode) ? stored.newCanvasNoteMode : DEFAULTS.newCanvasNoteMode, aiStyle: { ...DEFAULTS.aiStyle, ...stored.aiStyle }, aiCleanup: { ...DEFAULTS.aiCleanup, ...stored.aiCleanup }, aiUpdate: { ...DEFAULTS.aiUpdate, ...stored.aiUpdate }, defaultFont: BLOCK_FONT_IDS.includes(stored.defaultFont as BlockFontId) ? stored.defaultFont! : DEFAULTS.defaultFont };
        emit();
      }
    });
}

/** Non-React read of a preference. */
export function getUiPref<K extends keyof UiPrefs>(key: K): UiPrefs[K] {
  return prefs[key];
}

export function setUiPref<K extends keyof UiPrefs>(key: K, requested: UiPrefs[K]): void {
  const value = (key === "blockDisplay" ? blockDisplayOf(requested) : requested) as UiPrefs[K];
  if (prefs[key] === value) return;
  prefs = { ...prefs, [key]: value };
  emit();
  void getPersistence().meta.set(KEY, prefs);
}

function subscribe(listener: () => void) {
  ensureLoaded();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useUiPref<K extends keyof UiPrefs>(key: K): UiPrefs[K] {
  return useSyncExternalStore(
    subscribe,
    () => prefs[key],
    () => DEFAULTS[key],
  );
}

// Every update and merge follows the current update behaviour.
setUpdatePolicySource(() => {
  ensureLoaded();
  return prefs.aiUpdate;
});

// Every new text item, card and AI result gets the current default font.
setDefaultFontSource(() => {
  ensureLoaded();
  return prefs.defaultFont;
});

// Every AI proposal is styled with the current preference.
setResponseStyleSource(() => {
  ensureLoaded();
  return prefs.aiStyle;
});
