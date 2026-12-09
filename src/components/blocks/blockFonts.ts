/**
 * Fonts available to Acute text. Inter is self-hosted (`@fontsource-variable/inter`, loaded in the root layout); the rest
 * are Excalidraw's fonts, which Excalidraw registers (self-hosted) as `FontFace`s on `document.fonts`, so DOM text can
 * use them by family name — offline, loaded lazily, identical to canvas text.
 *
 * Inter is the default for notes (`DEFAULT_BLOCK_FONT`); Excalidraw's hand-drawn fonts come last.
 */
import type { BlockFontId } from "@/domain/content/blockStyle";

export interface BlockFont {
  id: BlockFontId;
  label: string;
  /** CSS font-family stack (Xiaolai is Excalidraw's CJK hand-drawn fallback). */
  css: string;
  /** Excalidraw `FONT_FAMILY` value, to map Excalidraw's current font to ours. */
  excalidraw?: number;
}

export const BLOCK_FONTS: readonly BlockFont[] = [
  // Inter 4 (variable weight, optical sizes, true italics); "Inter" is BlockNote's older static copy.
  { id: "inter", label: "Inter", css: '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", sans-serif' },
  { id: "nunito", label: "Nunito", css: 'Nunito, "Segoe UI Emoji", sans-serif', excalidraw: 6 },
  { id: "liberation", label: "Liberation Sans", css: '"Liberation Sans", Arial, Helvetica, sans-serif', excalidraw: 9 },
  { id: "comic", label: "Comic Shanns", css: '"Comic Shanns", "Segoe UI Emoji", sans-serif', excalidraw: 8 },
  { id: "lilita", label: "Lilita One", css: '"Lilita One", "Segoe UI Emoji", sans-serif', excalidraw: 7 },
  { id: "cascadia", label: "Cascadia (code)", css: 'Cascadia, ui-monospace, "SFMono-Regular", Consolas, monospace', excalidraw: 3 },
  { id: "excalifont", label: "Excalifont", css: 'Excalifont, Xiaolai, "Segoe UI Emoji", sans-serif', excalidraw: 5 },
  { id: "virgil", label: "Virgil", css: 'Virgil, Excalifont, Xiaolai, sans-serif', excalidraw: 1 },
];

const BY_ID = new Map(BLOCK_FONTS.map((f) => [f.id, f]));

export function fontCss(id: BlockFontId): string {
  return BY_ID.get(id)?.css ?? BLOCK_FONTS[0]!.css;
}

/** Our font for an Excalidraw `FONT_FAMILY` value (e.g. the current text tool font). */
export function fontFromExcalidraw(value: number | undefined): BlockFontId | undefined {
  return BLOCK_FONTS.find((f) => f.excalidraw === value)?.id;
}

/**
 * Excalidraw's font for native text (shape and arrow labels) standing in for a font Excalidraw can't draw (Inter):
 * Nunito, Excalidraw's "Normal" font — never its hand-drawn one.
 */
export const NATIVE_STAND_IN_FONT = 6;

/** The Excalidraw `FONT_FAMILY` value native text uses for one of our fonts: its twin, or the stand-in. */
export function nativeFontOf(id: BlockFontId): number {
  return BY_ID.get(id)?.excalidraw ?? NATIVE_STAND_IN_FONT;
}

/** Families in our stacks that are the system's, not self-hosted `FontFace`s. */
const SYSTEM_FAMILIES = new Set(['"Segoe UI Emoji"', "Arial", "Helvetica", "ui-monospace", '"SFMono-Regular"', "Consolas", "monospace", "system-ui", "-apple-system", '"Segoe UI"', "sans-serif"]);

/**
 * The self-hosted families native text in an Excalidraw font is drawn with (Excalifont with its CJK fallback, Xiaolai),
 * as a CSS font-family list for `document.fonts.load` / `check`. An unknown value reads as the stand-in.
 */
export function nativeFontFamilies(value: number): string {
  const font = BLOCK_FONTS.find((f) => f.excalidraw === value) ?? BLOCK_FONTS.find((f) => f.excalidraw === NATIVE_STAND_IN_FONT)!;
  return font.css
    .split(",")
    .map((family) => family.trim())
    .filter((family) => !SYSTEM_FAMILIES.has(family))
    .join(", ");
}
