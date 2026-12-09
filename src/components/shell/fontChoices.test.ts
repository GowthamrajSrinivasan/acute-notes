import { describe, expect, it } from "vitest";
import { visibleFonts, visibleTitleFonts } from "./ResponseStyleSettings";

describe("font chips", () => {
  it("shows Default and clean title fonts; Excalidraw's hand-drawn fonts wait under Other", () => {
    expect(visibleTitleFonts("default")).toEqual(["default", "inter", "nunito", "lilita"]);
    expect(visibleTitleFonts("inter")).toEqual(["default", "inter", "nunito", "lilita"]);
  });

  it("a font chosen from Other takes the last place", () => {
    expect(visibleTitleFonts("excalifont")).toEqual(["default", "inter", "nunito", "excalifont"]);
    expect(visibleFonts(["inter", "nunito", "liberation"], "virgil")).toEqual(["inter", "nunito", "virgil"]);
  });
});
