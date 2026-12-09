export interface ICPConfig {
  slug: string;
  name: string;
  badge: string;
  heroHeadlinePrefix: string;
  heroHeadlineHighlight: string;
  heroHeadlineSuffix: string;
  heroSubtitle: string;
  problemHeadline: string;
  problemSub: string;
  ctaText: string;
}

export const ICP_VARIANTS: Record<string, ICPConfig> = {
  general: {
    slug: "general",
    name: "General Developers",
    badge: "THE WORKFLOW MISSING LAYER",
    heroHeadlinePrefix: "Vibe code faster.",
    heroHeadlineHighlight: "Actually understand",
    heroHeadlineSuffix: "what you built.",
    heroSubtitle:
      "A local-first visual canvas that your AI coding agent can read and write through MCP. Keep your architecture, decisions, and debugging trail in sync with your code.",
    problemHeadline: "AI can change your code faster than you can understand it.",
    problemSub: "Your codebase keeps evolving. Your mental model doesn't.",
    ctaText: "Get Free Access →",
  },
  "vibe-coding": {
    slug: "vibe-coding",
    name: "Vibe Coders",
    badge: "BUILT FOR VIBE CODING",
    heroHeadlinePrefix: "Build fast with AI.",
    heroHeadlineHighlight: "Never lose",
    heroHeadlineSuffix: "your mental model.",
    heroSubtitle:
      "Vibe coding makes you 10x faster. Acute Notes gives your AI workflow a visual memory so you always know what changed and why.",
    problemHeadline: "Vibe coding is fast. Until you try to debug 2 hours later.",
    problemSub: "AI changed 40 files in 10 minutes. Can you trace what connects to what?",
    ctaText: "Get Free Access for Vibe Coders →",
  },
  "claude-code": {
    slug: "claude-code",
    name: "Claude Code Users",
    badge: "CLAUDE CODE + MCP VISUAL CANVAS",
    heroHeadlinePrefix: "Give Claude Code",
    heroHeadlineHighlight: "a visual workspace",
    heroHeadlineSuffix: "in your IDE.",
    heroSubtitle:
      "Connect Claude Code directly to Acute Notes via MCP. Let Claude inspect your system map, update architecture diagrams, and visualize bugs while you code.",
    problemHeadline: "Claude Code edited your architecture. Did your understanding keep up?",
    problemSub: "Stop opening 15 tabs to trace terminal commands. See the full system map in real time.",
    ctaText: "Connect Claude Code via MCP →",
  },
  cursor: {
    slug: "cursor",
    name: "Cursor Users",
    badge: "CURSOR COMPACT CONTEXT",
    heroHeadlinePrefix: "Supercharge Cursor",
    heroHeadlineHighlight: "with visual memory.",
    heroHeadlineSuffix: "",
    heroSubtitle:
      "Use MCP in Cursor to sync your visual architecture canvas with composer output. Keep your codebase readable and your debugging visual.",
    problemHeadline: "Cursor Composer changed 12 files. What's the architectural impact?",
    problemSub: "Don't let Cursor rewrite your codebase in the dark. Keep a visual trail under your control.",
    ctaText: "Get Free Access for Cursor →",
  },
  codex: {
    slug: "codex",
    name: "Codex Users",
    badge: "CODEX & AGENTIC DEV",
    heroHeadlinePrefix: "Give your Codex agent",
    heroHeadlineHighlight: "a visual canvas",
    heroHeadlineSuffix: "to reason about.",
    heroSubtitle:
      "Acute Notes allows Codex and AI agents to propose diagram updates and dependency maps via MCP while you retain total control.",
    problemHeadline: "Codex moves fast. Make sure your system architecture stays clear.",
    problemSub: "Turn raw terminal diffs into structured visual diagrams instantly.",
    ctaText: "Try Acute Notes with Codex →",
  },
  "ai-developers": {
    slug: "ai-developers",
    name: "AI-Heavy Developers",
    badge: "FOR HIGH-VELOCITY AI DEVS",
    heroHeadlinePrefix: "AI agent speed.",
    heroHeadlineHighlight: "Human clarity.",
    heroHeadlineSuffix: "Zero context loss.",
    heroSubtitle:
      "When AI produces thousands of lines of code a day, Acute Notes ensures your mental model stays razor sharp with local visual diagrams.",
    problemHeadline: "Your AI agent is getting faster. Is your mental model keeping up?",
    problemSub: "Code changes fast. Your understanding shouldn't get left behind.",
    ctaText: "Get Free Access →",
  },
  "visual-debugging": {
    slug: "visual-debugging",
    name: "Debugging & Architecture",
    badge: "VISUAL DEBUGGING & ARCHITECTURE",
    heroHeadlinePrefix: "Trace bugs from",
    heroHeadlineHighlight: "symptom to fix",
    heroHeadlineSuffix: "visually.",
    heroSubtitle:
      "Turn complex debugging trails into a visual evidence map. Connect symptoms, affected services, and code changes in one place.",
    problemHeadline: "Where should you start debugging when AI wrote the service?",
    problemSub: "Stop blindly guessing. Map the investigation path on a visual canvas with your agent.",
    ctaText: "Start Visual Debugging →",
  },
};

export const DEFAULT_LANDING_DATA = {
  brand: {
    name: "Acute Notes",
    tagline: "Local-first visual canvas for AI coding workflows",
  },
  navLinks: [
    { label: "For Developers", href: "#problem" },
    { label: "Use Cases", href: "#features" },
    { label: "MCP", href: "#mcp" },
    { label: "Comparison", href: "#comparison" },
  ],
  heroBadges: [
    { icon: "🔒", text: "No account required" },
    { icon: "💻", text: "Your notes stay local" },
    { icon: "🔗", text: "Works with Claude Code, Codex, Cursor and more." },
  ],
  problemList: [
    { icon: "📦", text: "Build a feature" },
    { icon: "🔧", text: "Refactor something" },
    { icon: "🐛", text: "Fix a bug" },
    { icon: "🔌", text: "Add an API" },
    { icon: "📐", text: "Change the architecture" },
  ],
  problemQuestions: [
    { icon: "🧐", question: "Where does this service connect?" },
    { icon: "❓", question: "Why does this module exist?" },
    { icon: "📄", question: "What changed after that refactor?" },
    { icon: "⚠️", question: "Which parts of the architecture are now stale?" },
  ],
  features: [
    {
      id: "map",
      icon: "🗺️",
      color: "purple",
      title: "Map unfamiliar codebases",
      description: "Turn any repository into a clear, interactive visual map.",
      detail:
        "Ask your agent to explore the repository and build a visual map. See services, modules, dependencies and important flows without keeping the entire structure in your head.",
    },
    {
      id: "sync",
      icon: "🔄",
      color: "teal",
      title: "Keep architecture in sync",
      description: "Maintain context automatically as your code changes.",
      detail:
        "Your code changes constantly. Use Acute Notes to maintain the architectural context around those changes instead of letting your diagrams become stale documentation.",
    },
    {
      id: "debug",
      icon: "🐞",
      color: "pink",
      title: "Visualize debugging",
      description: "Turn investigations into a visual, shareable trail.",
      detail:
        "Turn symptom → investigation → evidence → affected code → fix into a visual trail you can return to later.",
    },
    {
      id: "review",
      icon: "🔍",
      color: "blue",
      title: "Review AI generated code",
      description: "See dependencies, missing tests and architectural impact.",
      detail:
        "Use the canvas to reason about affected components, missing tests, and implementation decisions before blindly accepting the next AI-generated change.",
    },
    {
      id: "docs",
      icon: "📄",
      color: "orange",
      title: "Turn docs into diagrams",
      description: "Convert Markdown, RFCs and READMEs into editable visuals.",
      detail:
        "Start with your README → Markdown → RFC → architecture notes and turn that information into an editable visual workspace.",
    },
  ],
  mcpAgents: [
    "Claude Code",
    "Cursor",
    "Codex",
    "Windsurf",
    "Aider",
    "GitHub Copilot",
    "Custom MCP Agents",
  ],
  comparisonMatrix: [
    {
      capability: "Agent Integration",
      acuteNotes: "Full MCP support — Agent reads & proposes canvas updates",
      miro: "Manual dragging only",
      mermaid: "Text-based code requiring manual edits",
      staticDocs: "Dead Markdown files in git",
    },
    {
      capability: "Data Privacy",
      acuteNotes: "Local-First — Notes stay on your filesystem",
      miro: "Cloud hosted / Team account required",
      mermaid: "Local file dependent",
      staticDocs: "Local file in repo",
    },
    {
      capability: "Human Governance",
      acuteNotes: "Agent proposes → Human approves changes",
      miro: "No AI awareness",
      mermaid: "Manual edit check",
      staticDocs: "PR review required",
    },
    {
      capability: "Code Sync",
      acuteNotes: "Continuous via MCP context loop",
      miro: "Stale within 1 day",
      mermaid: "Desynchronizes quickly",
      staticDocs: "Outdated immediately after PR",
    },
    {
      capability: "Setup Time",
      acuteNotes: "Instant (Zero account needed)",
      miro: "Sign up, create board, invite team",
      mermaid: "Install extensions, write syntax",
      staticDocs: "Manual documentation writing",
    },
  ],
};
