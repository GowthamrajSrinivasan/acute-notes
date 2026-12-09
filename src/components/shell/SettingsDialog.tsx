"use client";

/**
 * ⋮ → Settings: preferences for this device that are not about AI (those are in AI settings). The default font is what
 * new text items, cards and AI results are written in; text already on a canvas keeps its own font.
 */
import { useEffect } from "react";
import { BLOCK_FONTS, fontCss } from "@/components/blocks/blockFonts";
import { CloseIcon } from "@/components/common/icons";
import { BLOCK_FONT_IDS, DEFAULT_BLOCK_FONT, type BlockFontId } from "@/domain/content/blockStyle";
import { setUiPref, useUiPref } from "@/state/uiPrefs";
import { FontChoices } from "./ResponseStyleSettings";

/** Text faces shown as choices; Excalidraw's display, code and hand-drawn fonts are under "Other". */
const SHOWN_FONTS: readonly string[] = ["inter", "nunito", "liberation"];

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const font = useUiPref("defaultFont");
  const label = BLOCK_FONTS.find((f) => f.id === DEFAULT_BLOCK_FONT)?.label ?? DEFAULT_BLOCK_FONT;

  // The font menu stops its own Escape (capture phase), so this closes the dialog only when the menu is shut.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="acute-dialog__backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="acute-dialog acute-ai-settings acute-settings" role="dialog" aria-modal="true" aria-labelledby="acute-settings-title">
        <header className="acute-ai-settings__header">
          <div>
            <h2 id="acute-settings-title" className="acute-ai-settings__title">
              Settings
            </h2>
            <p className="acute-ai-settings__subtitle">Saved on this device.</p>
          </div>
          <button type="button" className="acute-ai-settings__close" aria-label="Close" autoFocus onClick={onClose}>
            <CloseIcon size={16} />
          </button>
        </header>

        <div className="acute-ai-settings__body">
          <section className="acute-ai-settings__mode acute-settings__section" aria-labelledby="acute-settings-font-title">
            <div>
              <div id="acute-settings-font-title" className="acute-ai-settings__footer-title">
                Default font
              </div>
              <p className="acute-ai-settings__footer-hint">
                For new text, cards and AI results. Text already on the canvas keeps its font. Labels on shapes and arrows use Nunito
                when Excalidraw can&apos;t draw the font.{" "}
                {font !== DEFAULT_BLOCK_FONT && (
                  <button type="button" className="acute-ask-ai__link" onClick={() => setUiPref("defaultFont", DEFAULT_BLOCK_FONT)}>
                    Reset to {label}
                  </button>
                )}
              </p>
            </div>
            <FontChoices
              label="Default font"
              name="acute-settings-default-font"
              shown={SHOWN_FONTS}
              choices={BLOCK_FONTS.map((f) => f.id)}
              value={font}
              onChange={(id) => {
                if (BLOCK_FONT_IDS.includes(id as BlockFontId)) setUiPref("defaultFont", id as BlockFontId);
              }}
            />
            <div className="acute-settings__sample" style={{ fontFamily: fontCss(font) }} aria-hidden="true">
              <div className="acute-settings__sample-title">Weekly review</div>
              <p>Ideas worth keeping, written down the moment they arrive: decisions, open questions and next steps.</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
