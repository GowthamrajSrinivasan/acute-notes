import { afterEach, describe, expect, it } from "vitest";
import { BLOCK_FONTS, fontCss, fontFromExcalidraw, NATIVE_STAND_IN_FONT, nativeFontFamilies, nativeFontOf } from "@/components/blocks/blockFonts";
import { getEmbedRef } from "../canvas/adapter";
import {
  CARD_STYLE,
  DEFAULT_BLOCK_FONT,
  defaultBlockFont,
  newCardStyle,
  newTextItemStyle,
  normalizeBlockStyle,
  setDefaultFontSource,
  TEXT_ITEM_STYLE,
  type BlockFontId,
} from "./blockStyle";

afterEach(() => setDefaultFontSource(() => DEFAULT_BLOCK_FONT));

describe("block style", () => {
  it("defaults legacy blocks (no stored style) to the card style", () => {
    const ref = getEmbedRef({ customData: { acute: { kind: "rich-block", blockType: "text", documentId: "d" } } });
    expect(ref).toMatchObject({ kind: "rich-block", style: CARD_STYLE });
  });

  it("keeps valid fields and repairs invalid ones from the fallback", () => {
    const style = normalizeBlockStyle(
      { frame: "none", fontFamily: "nope", fontSize: 9999, textAlign: "center", textColor: "#e03131", autoWidth: false },
      TEXT_ITEM_STYLE,
    );
    expect(style).toEqual({
      frame: "none",
      fontFamily: TEXT_ITEM_STYLE.fontFamily,
      fontSize: TEXT_ITEM_STYLE.fontSize,
      textAlign: "center",
      textColor: "#e03131",
      autoWidth: false,
    });
    expect(normalizeBlockStyle("garbage", TEXT_ITEM_STYLE)).toBe(TEXT_ITEM_STYLE);
  });

  it("maps Excalidraw font families to block fonts", () => {
    expect(fontFromExcalidraw(5)).toBe("excalifont");
    expect(fontFromExcalidraw(3)).toBe("cascadia");
    expect(fontFromExcalidraw(42)).toBeUndefined();
    expect(fontCss("nunito")).toContain("Nunito");
  });
});

describe("the default font", () => {
  it("is Inter 4 (self-hosted, not one of Excalidraw's fonts), first in every font list", () => {
    expect(DEFAULT_BLOCK_FONT).toBe("inter");
    expect(BLOCK_FONTS[0]!.id).toBe("inter");
    expect(fontCss("inter")).toMatch(/^"Inter Variable", Inter,/);
    // No Excalidraw font in its fallback stack, and an unknown font reads as Inter, not the hand-drawn font.
    expect(fontCss("inter")).not.toMatch(/Assistant|Excalifont|Virgil/);
    expect(fontCss("papyrus" as BlockFontId)).toBe(fontCss("inter"));
  });

  it("is what new text items and cards get", () => {
    expect(newTextItemStyle()).toEqual({ ...TEXT_ITEM_STYLE, fontFamily: "inter" });
    expect(newCardStyle()).toEqual({ ...CARD_STYLE, fontFamily: "inter" });
    setDefaultFontSource(() => "nunito");
    expect(defaultBlockFont()).toBe("nunito");
    expect(newTextItemStyle().fontFamily).toBe("nunito");
    expect(newCardStyle()).toMatchObject({ frame: "card", fontFamily: "nunito", fontSize: 14 });
  });

  it("never changes stored items: their fallback stays Inter whatever the setting", () => {
    setDefaultFontSource(() => "excalifont");
    expect(CARD_STYLE.fontFamily).toBe("inter");
    expect(getEmbedRef({ customData: { acute: { kind: "rich-block", blockType: "text", documentId: "d" } } })).toMatchObject({ style: { fontFamily: "inter" } });
    expect(normalizeBlockStyle({ frame: "none", fontFamily: "lilita" }, TEXT_ITEM_STYLE).fontFamily).toBe("lilita");
  });

  it("falls back to Inter when the setting holds an unknown font", () => {
    setDefaultFontSource(() => "papyrus" as BlockFontId);
    expect(defaultBlockFont()).toBe("inter");
  });

  it("has a native stand-in for Excalidraw-drawn labels: its twin, else Nunito, never the hand-drawn font", () => {
    expect(NATIVE_STAND_IN_FONT).toBe(6);
    expect(nativeFontOf("inter")).toBe(6);
    expect(nativeFontOf("nunito")).toBe(6);
    expect(nativeFontOf("liberation")).toBe(9);
    expect(nativeFontOf("excalifont")).toBe(5);
  });

  it("names the self-hosted families native labels load (for the label-font preload)", () => {
    expect(nativeFontFamilies(6)).toBe("Nunito");
    expect(nativeFontFamilies(5)).toBe("Excalifont, Xiaolai");
    expect(nativeFontFamilies(9)).toBe('"Liberation Sans"');
    expect(nativeFontFamilies(42)).toBe("Nunito");
  });
});
