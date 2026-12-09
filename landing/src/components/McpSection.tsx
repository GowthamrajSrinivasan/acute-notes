"use client";

import React from "react";

export function McpSection() {
  return (
    <section
      className="mcp-section"
      id="mcp"
      style={{
        background: "linear-gradient(180deg, #f8fafc 0%, #ffffff 100%)",
        padding: "100px 0 80px",
        borderBottom: "1px solid #e2e8f0",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Background Soft Glow */}
      <div
        style={{
          position: "absolute",
          top: "20%",
          right: "10%",
          width: "500px",
          height: "500px",
          background: "radial-gradient(circle, rgba(139, 92, 246, 0.06) 0%, rgba(255, 255, 255, 0) 70%)",
          pointerEvents: "none",
        }}
      />

      <div className="wrap">
        <div className="mcp-grid">
          {/* LEFT COLUMN: Headline & Single Unified Card */}
          <div className="mcp-left-col">
            <span
              className="mcp-badge"
              style={{
                display: "inline-block",
                padding: "6px 14px",
                background: "#eff6ff",
                color: "#4f46e5",
                borderRadius: "20px",
                fontSize: "12px",
                fontWeight: 700,
                letterSpacing: "0.05em",
                marginBottom: "20px",
                border: "1px solid #dbeafe",
              }}
            >
              MCP INTEGRATION
            </span>

            <h2
              style={{
                fontSize: "clamp(32px, 4.5vw, 52px)",
                fontWeight: 800,
                lineHeight: 1.15,
                color: "#0f172a",
                letterSpacing: "-0.03em",
                marginBottom: "20px",
              }}
            >
              Give your AI agent{" "}
              <span
                style={{
                  background: "linear-gradient(135deg, #3b82f6 0%, #8b5cf6 50%, #d946ef 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                }}
              >
                the context
              </span>{" "}
              behind your code.
            </h2>

            <p
              style={{
                fontSize: "16px",
                lineHeight: 1.65,
                color: "#475569",
                marginBottom: "32px",
                maxWidth: "540px",
              }}
            >
              Your repository tells your agent what the code does. Acute Notes gives it the visual context around it — architecture, relationships, decisions, and investigations.
            </p>

            {/* Single Compact Unified Feature Card */}
            <div className="mcp-single-card">
              <div className="mcp-single-card-grid">
                {/* Architecture */}
                <div className="mcp-single-card-item">
                  <div className="mcp-card-icon-box" style={{ background: "#f3e8ff", color: "#9333ea" }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                      <polyline points="9 22 9 12 15 12 15 22" />
                    </svg>
                  </div>
                  <div>
                    <h4 style={{ fontSize: "15px", fontWeight: 700, color: "#0f172a", marginBottom: "2px" }}>
                      Architecture
                    </h4>
                    <p style={{ fontSize: "13px", color: "#64748b", lineHeight: 1.35 }}>
                      See how everything fits together
                    </p>
                  </div>
                </div>

                {/* Decisions */}
                <div className="mcp-single-card-item">
                  <div className="mcp-card-icon-box" style={{ background: "#dcfce7", color: "#16a34a" }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="3" width="7" height="7" rx="1" />
                      <rect x="14" y="14" width="7" height="7" rx="1" />
                      <rect x="3" y="14" width="7" height="7" rx="1" />
                    </svg>
                  </div>
                  <div>
                    <h4 style={{ fontSize: "15px", fontWeight: 700, color: "#0f172a", marginBottom: "2px" }}>
                      Decisions
                    </h4>
                    <p style={{ fontSize: "13px", color: "#64748b", lineHeight: 1.35 }}>
                      Keep design and technical decisions
                    </p>
                  </div>
                </div>

                {/* Relationships */}
                <div className="mcp-single-card-item">
                  <div className="mcp-card-icon-box" style={{ background: "#dbeafe", color: "#2563eb" }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="18" cy="5" r="3" />
                      <circle cx="6" cy="12" r="3" />
                      <circle cx="18" cy="19" r="3" />
                      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                    </svg>
                  </div>
                  <div>
                    <h4 style={{ fontSize: "15px", fontWeight: 700, color: "#0f172a", marginBottom: "2px" }}>
                      Relationships
                    </h4>
                    <p style={{ fontSize: "13px", color: "#64748b", lineHeight: 1.35 }}>
                      Understand dependencies
                    </p>
                  </div>
                </div>

                {/* Debugging */}
                <div className="mcp-single-card-item">
                  <div className="mcp-card-icon-box" style={{ background: "#ffe4e6", color: "#e11d48" }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                    </svg>
                  </div>
                  <div>
                    <h4 style={{ fontSize: "15px", fontWeight: 700, color: "#0f172a", marginBottom: "2px" }}>
                      Debugging
                    </h4>
                    <p style={{ fontSize: "13px", color: "#64748b", lineHeight: 1.35 }}>
                      Turn investigations into visual context
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Flow Diagram */}
          <div className="mcp-right-col">
            <div className="mcp-flow-container">
              
              {/* TOP CONTAINER: AI AGENTS */}
              <div className="mcp-flow-step">
                <div className="mcp-agent-box">
                  <h3 className="mcp-box-title">Your AI coding agent</h3>
                  
                  <div className="mcp-agents-flex">
                    <span className="agent-pill">Claude Code</span>
                    <span className="agent-pill">Cursor</span>
                    <span className="agent-pill">Codex</span>
                    <span className="agent-pill">Windsurf</span>
                    <span className="agent-pill">Aider</span>
                    <span className="agent-pill">GitHub Copilot</span>
                  </div>

                  <p className="mcp-agent-footer">and other MCP compatible agents</p>
                </div>
              </div>

              {/* CONNECTOR 1: DOWN TO MCP */}
              <div className="mcp-connector">
                <div className="mcp-line" />
                <div className="mcp-pill-glow">
                  MCP
                </div>
                <div className="mcp-line" />
              </div>

              {/* MIDDLE CONTAINER: ACUTE NOTES WINDOW */}
              <div className="mcp-flow-step">
                <div className="mcp-window">
                  {/* Window Bar */}
                  <div className="mcp-window-header">
                    <div className="mcp-window-title">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style={{ marginRight: 6 }}>
                        <polygon points="12 2 2 22 22 22" fill="url(#acuteGrad)" />
                        <defs>
                          <linearGradient id="acuteGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
                            <stop stopColor="#6366f1" />
                            <stop offset="1" stopColor="#a855f7" />
                          </linearGradient>
                        </defs>
                      </svg>
                      Acute Notes
                    </div>
                    <div className="mcp-window-dots">
                      <span />
                      <span />
                      <span />
                    </div>
                  </div>

                  {/* Window Canvas Body */}
                  <div className="mcp-window-body">
                    {/* Diagram Section */}
                    <div className="mcp-diagram-area">
                      {/* Top Node */}
                      <div className="mcp-node-row center">
                        <div className="mcp-node node-blue">Web App</div>
                      </div>

                      {/* Connecting Lines down */}
                      <div className="mcp-node-lines">
                        <svg width="100%" height="30" viewBox="0 0 300 30" fill="none" preserveAspectRatio="none">
                          <path d="M 150 0 L 50 30" stroke="#cbd5e1" strokeWidth="1.5" />
                          <path d="M 150 0 L 150 30" stroke="#cbd5e1" strokeWidth="1.5" />
                          <path d="M 150 0 L 250 30" stroke="#cbd5e1" strokeWidth="1.5" />
                        </svg>
                      </div>

                      {/* Middle Services Row */}
                      <div className="mcp-node-row space-between">
                        <div className="mcp-node node-purple">Auth Service</div>
                        <div className="mcp-node node-green">User Service</div>
                        <div className="mcp-node node-yellow">Payment Service</div>
                      </div>

                      {/* Connecting Lines to DB & Queue */}
                      <div className="mcp-node-lines">
                        <svg width="100%" height="30" viewBox="0 0 300 30" fill="none" preserveAspectRatio="none">
                          <path d="M 80 0 L 100 30" stroke="#cbd5e1" strokeWidth="1.5" />
                          <path d="M 220 0 L 200 30" stroke="#cbd5e1" strokeWidth="1.5" />
                        </svg>
                      </div>

                      {/* Bottom Storage Row */}
                      <div className="mcp-node-row center gap-6">
                        <div className="mcp-node node-pink">Database</div>
                        <div className="mcp-node node-teal">Message Queue</div>
                      </div>
                    </div>

                    {/* Right Panel Section */}
                    <div className="mcp-panel-area">
                      <div className="mcp-panel-title">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                          <circle cx="12" cy="7" r="4" />
                        </svg>
                        Project Context
                      </div>

                      <ul className="mcp-panel-list">
                        <li>
                          <span className="item-icon">🗺️</span> Architecture Map
                        </li>
                        <li>
                          <span className="item-icon">📋</span> Design Decisions
                        </li>
                        <li>
                          <span className="item-icon">🔍</span> Debug Investigations
                        </li>
                        <li>
                          <span className="item-icon">🔗</span> Component Relationships
                        </li>
                        <li>
                          <span className="item-icon">⏱️</span> Change History
                        </li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>

              {/* CONNECTOR 2: DOWN TO CODEBASE */}
              <div className="mcp-connector short">
                <div className="mcp-line" />
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M6 0L6 10M6 10L1 5M6 10L11 5" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>

              {/* BOTTOM CONTAINER: YOUR CODEBASE */}
              <div className="mcp-flow-step">
                <div className="mcp-codebase-box">
                  <div className="mcp-codebase-header">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" style={{ color: "#0f172a" }}>
                      <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
                    </svg>
                    <span style={{ fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>Your codebase</span>
                  </div>

                  <div className="mcp-folders-flex">
                    <span className="folder-pill">
                      <span className="folder-icon">📁</span> /src
                    </span>
                    <span className="folder-pill">
                      <span className="folder-icon">📁</span> /api
                    </span>
                    <span className="folder-pill">
                      <span className="folder-icon">📁</span> /services
                    </span>
                    <span className="folder-pill">
                      <span className="folder-icon">📁</span> /database
                    </span>
                    <span className="folder-pill ellipsis">...</span>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
