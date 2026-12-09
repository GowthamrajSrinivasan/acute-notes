import type { Metadata, Viewport } from "next";
import { PinchZoomGuard } from "@/components/common/PinchZoomGuard";
// The default note font (see `components/blocks/blockFonts.ts`): Inter 4, self-hosted so it works offline. Variable
// weight and optical size (a display cut for headings), with true italics; each script subset loads only when used.
import "@fontsource-variable/inter/opsz.css";
import "@fontsource-variable/inter/opsz-italic.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Acute-Notes",
  description: "A fast infinite canvas where anything can become real, structured content.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <PinchZoomGuard />
        {children}
      </body>
    </html>
  );
}
