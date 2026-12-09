"use client";

import { ICPConfig, DEFAULT_LANDING_DATA } from "@/config/landingConfig";

interface HeroProps {
  icpConfig?: ICPConfig;
}

export function Hero({ icpConfig }: HeroProps) {
  const headlinePrefix = icpConfig?.heroHeadlinePrefix || "Vibe code faster.";
  const headlineHighlight = icpConfig?.heroHeadlineHighlight || "Actually understand";
  const headlineSuffix = icpConfig?.heroHeadlineSuffix || "what you built.";
  const subtitle =
    icpConfig?.heroSubtitle ||
    "A local-first visual canvas that your AI coding agent can read and write through MCP. Keep your architecture, decisions, and debugging trail in sync with your code.";
  const ctaText = icpConfig?.ctaText || "Get Free Access →";

  return (
    <section className="hero-section">
      <div className="wrap hero-grid">
        {/* ── LEFT: Copy ── */}
        <div className="hero-content">
          <h1 className="hero-title">
            {headlinePrefix}
            <br />
            <span className="hero-handwritten-highlight">{headlineHighlight}</span>
            <br />
            {headlineSuffix}
          </h1>
          <p className="hero-subtitle">{subtitle}</p>

          <div className="hero-actions">
            <a href="#waitlist" className="btn-cta-primary">{ctaText}</a>
            <a href="#features" className="btn-cta-outline">
              How it helps Devs ↓
            </a>
          </div>

          <div className="hero-badges">
            {DEFAULT_LANDING_DATA.heroBadges.map((b, i) => (
              <div key={i} className="hero-badge-item">
                <span>{b.icon}</span>
                <span>{b.text}</span>
              </div>
            ))}
          </div>
        </div>

        {/* ── RIGHT: Canvas Window ── */}
        <div className="demo-window-wrapper" id="demo">
          <div className="demo-window">

            {/* Window chrome header */}
            <div className="window-header">
              <div className="window-dots">
                <div className="window-dot dot-red" />
                <div className="window-dot dot-yellow" />
                <div className="window-dot dot-green" />
              </div>

              {/* Logo tab — always visible */}
              <div className="window-title-tab">
                <img src="/logo.png" alt="Logo" style={{ width: "14px", height: "14px", borderRadius: "3px" }} />
                <span>Acute Notes</span>
              </div>

              {/* Extra tabs — hidden on narrow screens via CSS */}
              <div className="window-tab-extras">
                <div className="window-title-tab window-tab-secondary">
                  <span>📁</span><span>My Project</span>
                </div>
                <div className="window-title-tab window-tab-secondary">
                  <span>📐</span><span>Architecture</span>
                </div>
              </div>

              {/* Actions — always visible */}
              <div className="window-actions">
                <span className="window-action-btn">Share</span>
                <span className="window-action-btn window-action-start">Start</span>
              </div>
            </div>

            {/* Canvas viewport — structured diagram */}
            <div className="canvas-viewport" id="canvas-viewport">

              {/* Dot-grid background rendered by CSS */}

              {/* Handwritten annotation top-right */}
              <div className="hand-annotation ann-top-right">
                Understand<br />Your System<br />Visually ↗
              </div>

              {/* Structured node diagram */}
              <div className="canvas-diagram">

                {/* Row 1: Frontend */}
                <div className="diagram-row diagram-row-top">
                  <div className="canvas-node node-frontend">
                    <span>🌐</span> Web App (Frontend)
                  </div>
                </div>

                {/* Connector lines row (Row 1 -> Row 2) */}
                <div className="diagram-connectors">
                  <svg className="hero-connector-svg" width="100%" height="36" style={{ overflow: "visible", display: "block" }}>
                    <defs>
                      <marker
                        id="hero-arrowhead"
                        viewBox="0 0 10 10"
                        refX="5"
                        refY="5"
                        markerWidth="6"
                        markerHeight="6"
                        orient="auto-start-reverse"
                      >
                        <path d="M 0 0 L 10 5 L 0 10 z" fill="#6366f1" />
                      </marker>
                    </defs>
                    {/* Stem down from Web App (Frontend) */}
                    <line className="connector-stem-top" x1="50%" y1="0" x2="50%" y2="16" stroke="#6366f1" strokeWidth="2" />
                    {/* Horizontal branching bar */}
                    <line className="connector-branch-horiz" x1="18%" y1="16" x2="82%" y2="16" stroke="#6366f1" strokeWidth="2" />
                    {/* Downward arrow to Auth Service */}
                    <line className="connector-drop-left" x1="18%" y1="16" x2="18%" y2="32" stroke="#6366f1" strokeWidth="2" markerEnd="url(#hero-arrowhead)" />
                    {/* Downward arrow to User Service */}
                    <line className="connector-drop-center" x1="50%" y1="16" x2="50%" y2="32" stroke="#6366f1" strokeWidth="2" markerEnd="url(#hero-arrowhead)" />
                    {/* Downward arrow to Payment Service */}
                    <line className="connector-drop-right" x1="82%" y1="16" x2="82%" y2="32" stroke="#6366f1" strokeWidth="2" markerEnd="url(#hero-arrowhead)" />
                  </svg>
                </div>

                {/* Row 2: Services */}
                <div className="diagram-row diagram-row-mid">
                  <div className="canvas-node node-auth">
                    <span>🔑</span> Auth Service
                  </div>
                  <div className="canvas-node node-user">
                    <span>👤</span> User Service
                  </div>
                  {/* Payment hidden on mobile */}
                  <div className="canvas-node node-payment canvas-node-hide-mobile">
                    <span>💳</span> Payment Service
                  </div>
                </div>

                {/* Connector lines to DB (Row 2 -> Row 3) */}
                <div className="diagram-connectors">
                  <svg className="hero-connector-svg-db" width="100%" height="32" style={{ overflow: "visible", display: "block" }}>
                    <line x1="50%" y1="0" x2="50%" y2="28" stroke="#6366f1" strokeWidth="2" markerEnd="url(#hero-arrowhead)" />
                  </svg>
                </div>

                {/* Row 3: Database */}
                <div className="diagram-row diagram-row-bot">
                  <div className="canvas-node node-db">
                    <span>🗄️</span> Database
                  </div>
                </div>
              </div>

              {/* Floating MCP Badge — bottom right */}
              <div className="mcp-floating-card">
                <div className="mcp-card-head">
                  <span>🤖</span> Claude Code (via MCP)
                </div>
                <div className="mcp-card-check"><span>✓</span> Read context</div>
                <div className="mcp-card-check"><span>✓</span> Propose changes</div>
                <div className="mcp-card-check"><span>✓</span> Keep it updated</div>
              </div>

              {/* Handwritten note bottom left */}
              <div className="hand-annotation ann-bottom-left">
                Keep this<br />in sync with<br />your codebase
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
