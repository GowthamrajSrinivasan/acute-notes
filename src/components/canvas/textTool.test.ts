import { afterEach, describe, expect, it, vi } from "vitest";

// Excalidraw cannot load under node; these functions only read the element.
vi.mock("@excalidraw/excalidraw", () => ({}));
vi.mock("./richBlocks", () => ({ insertRichBlock: vi.fn() }));
import type { ExcalidrawTextElement } from "@excalidraw/excalidraw/element/types";
import { DEFAULT_BLOCK_FONT, setDefaultFontSource } from "@/domain/content/blockStyle";
import { newTextStyleFromTool, styleFromNative } from "./textTool";

const native = (fontFamily: number, extra: Partial<ExcalidrawTextElement> = {}) =>
  ({ fontFamily, fontSize: 20, textAlign: "left", strokeColor: "#1e1e1e", ...extra }) as unknown as ExcalidrawTextElement;

afterEach(() => setDefaultFontSource(() => DEFAULT_BLOCK_FONT));

describe("a text item started with Excalidraw's text tool", () => {
  it("gets the default font when Excalidraw's current font is its stand-in (Nunito for Inter)", () => {
    expect(newTextStyleFromTool(native(6))).toMatchObject({ frame: "none", fontFamily: "inter", fontSize: 20, textAlign: "left" });
  });

  it("keeps a font picked in Excalidraw's panel", () => {
    expect(newTextStyleFromTool(native(5)).fontFamily).toBe("excalifont");
    expect(newTextStyleFromTool(native(8)).fontFamily).toBe("comic");
  });

  it("follows the default font setting", () => {
    setDefaultFontSource(() => "liberation");
    expect(newTextStyleFromTool(native(9)).fontFamily).toBe("liberation");
    // Nunito is no longer a stand-in: it is kept as Nunito.
    expect(newTextStyleFromTool(native(6)).fontFamily).toBe("nunito");
  });

  it("keeps size, alignment and a non-default colour", () => {
    expect(newTextStyleFromTool(native(6, { fontSize: 28, textAlign: "center", strokeColor: "#e03131" }))).toMatchObject({
      fontFamily: "inter",
      fontSize: 28,
      textAlign: "center",
      textColor: "#e03131",
    });
  });
});

describe("converting or copying native text", () => {
  it("keeps the text's real font (Nunito stays Nunito); a font we don't have becomes the default font", () => {
    expect(styleFromNative(native(6)).fontFamily).toBe("nunito");
    expect(styleFromNative(native(5)).fontFamily).toBe("excalifont");
    expect(styleFromNative(native(2)).fontFamily).toBe("inter");
  });
});
