"use client";

import { ICPConfig } from "@/config/landingConfig";

interface SolutionSectionProps {
  icpConfig?: ICPConfig;
}

export function SolutionSection({ icpConfig }: SolutionSectionProps) {
  const ctaText = icpConfig?.ctaText || "Get Free Access →";

  return (
    <section className="solution-section" id="solution">
      <div className="wrap solution-grid">
        {/* Left Column: Solution Copy */}
        <div>
          <span className="section-pill-badge" style={{ background: "#dcfce7", color: "#166534" }}>
            THE SOLUTION
          </span>
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(34px, 3.8vw, 48px)",
              fontWeight: 800,
              lineHeight: 1.12,
              letterSpacing: "-0.03em",
              color: "#0f172a",
              marginBottom: "20px",
            }}
          >
            <span
              style={{
                background: "linear-gradient(120deg, #6366f1 0%, #a855f7 100%)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              Share a canvas
            </span>{" "}
            with
            <br />
            your AI agent.
          </h2>
          <p style={{ fontSize: "16px", lineHeight: 1.6, color: "#475569", marginBottom: "24px" }}>
            Acute Notes connects your <strong>AI coding agent</strong>, <strong>visual canvas</strong> and{" "}
            <strong>codebase</strong> through MCP.
            <br /><br />
            See, investigate and reason about your software — while your agent helps keep it updated.
          </p>

          <a href="#waitlist" className="btn-cta-primary">
            {ctaText}
          </a>
        </div>

        {/* Right Column: Solution Visual (Terminal + MCP Bridge + Canvas Mockup) */}
        <div className="solution-visual-box">
          {/* Terminal Card */}
          <div className="terminal-card">
            <div style={{ color: "#94a3b8", marginBottom: "8px", fontWeight: 700 }}>🤖 Claude Code</div>
            <div style={{ color: "#e2e8f0", marginBottom: "12px" }}>
              &gt; map this repository and create an architecture diagram in Acute Notes using MCP
            </div>
            <div style={{ color: "#34d399", marginBottom: "4px" }}>✓ Analyzing codebase...</div>
            <div style={{ color: "#34d399", marginBottom: "4px" }}>✓ Creating components...</div>
            <div style={{ color: "#34d399", marginBottom: "4px" }}>✓ Building relationships...</div>
            <div style={{ color: "#34d399" }}>✓ Updating your canvas...</div>

            <div
              style={{
                marginTop: "16px",
                padding: "6px 10px",
                background: "rgba(255,255,255,0.05)",
                borderRadius: "4px",
                color: "#64748b",
                fontSize: "11px",
              }}
            >
              Ask anything... ↵
            </div>
          </div>

          {/* MCP Bridge Badge */}
          <div className="mcp-bridge-badge">
            MCP<br />⚡
          </div>

          {/* Canvas Mini Card */}
          <div className="canvas-mini-card">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "11px",
                fontWeight: 700,
                color: "#475569",
                marginBottom: "12px",
              }}
            >
              <img src="/logo.png" alt="Logo" style={{ width: "14px", height: "14px", borderRadius: "3px" }} /> Acute Notes <span style={{ marginLeft: "auto", color: "#94a3b8" }}>My Project</span>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                alignItems: "center",
              }}
            >
              <div
                style={{
                  padding: "4px 12px",
                  background: "#e0e7ff",
                  border: "1.5px solid #6366f1",
                  borderRadius: "6px",
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#3730a3",
                }}
              >
                Web App
              </div>

              <div style={{ display: "flex", gap: "6px" }}>
                <div
                  style={{
                    padding: "4px 8px",
                    background: "#fce7f3",
                    border: "1px solid #ec4899",
                    borderRadius: "6px",
                    fontSize: "10px",
                    fontWeight: 700,
                    color: "#831843",
                  }}
                >
                  Auth Service
                </div>
                <div
                  style={{
                    padding: "4px 8px",
                    background: "#d1fae5",
                    border: "1px solid #10b981",
                    borderRadius: "6px",
                    fontSize: "10px",
                    fontWeight: 700,
                    color: "#065f46",
                  }}
                >
                  User Service
                </div>
              </div>

              <div style={{ display: "flex", gap: "6px" }}>
                <div
                  style={{
                    padding: "4px 8px",
                    background: "#fee2e2",
                    border: "1px solid #ef4444",
                    borderRadius: "6px",
                    fontSize: "10px",
                    fontWeight: 700,
                    color: "#991b1b",
                  }}
                >
                  Database
                </div>
                <div
                  style={{
                    padding: "4px 8px",
                    background: "#cffaff",
                    border: "1px solid #06b6d4",
                    borderRadius: "6px",
                    fontSize: "10px",
                    fontWeight: 700,
                    color: "#155e75",
                  }}
                >
                  Message Queue
                </div>
              </div>
            </div>

            <div
              style={{
                fontFamily: "var(--font-hand)",
                fontSize: "16px",
                color: "#6366f1",
                textAlign: "center",
                marginTop: "12px",
                lineHeight: 1.1,
              }}
            >
              Your agent can read and write to your canvas through MCP
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
