import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Acute Notes — Local-first visual canvas for AI coding workflows",
  description:
    "A local-first visual canvas that your AI coding agent can read and write through MCP. Keep your architecture, decisions, and debugging trail in sync with your code.",
  keywords: [
    "Acute Notes",
    "MCP",
    "Claude Code",
    "Cursor",
    "Codex",
    "Visual Canvas",
    "Local First",
    "Vibe Coding",
    "Architecture Diagrams",
  ],
  openGraph: {
    title: "Acute Notes — Give your AI coding agent a visual memory",
    description:
      "Acute Notes connects your AI coding agent, visual canvas, and codebase through MCP.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
