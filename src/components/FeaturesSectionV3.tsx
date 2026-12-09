"use client";

// Note: no .map() with fragments in this file — key warnings already resolved
export function FeaturesSectionV3() {
  return (
    <section
      id="features"
      style={{
        background: "#f8fafc",
        padding: "90px 0",
        borderBottom: "1px solid #e2e8f0",
      }}
    >
      <div className="wrap">
        {/* ─── Section Header ─── */}
        <div className="features-v3-header">
          <div>
            <span
              className="section-pill-badge"
              style={{ background: "#d1fae5", color: "#065f46", marginBottom: "20px" }}
            >
              WHAT YOU CAN DO
            </span>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(38px, 4vw, 52px)",
                fontWeight: 800,
                lineHeight: 1.1,
                letterSpacing: "-0.035em",
                color: "#0f172a",
                marginBottom: "20px",
              }}
            >
              Give your AI agent{" "}
              <span
                style={{
                  background: "linear-gradient(120deg, #6366f1 0%, #a855f7 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                }}
              >
                a visual memory.
              </span>
            </h2>
            <p style={{ fontSize: "16px", color: "#475569", lineHeight: 1.65, maxWidth: "560px" }}>
              From exploring a codebase to debugging a messy change, keep the important context visible — and let your AI agent help keep it up to date through MCP.
            </p>
          </div>

          {/* Handwritten annotation below section description text */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "14px",
              marginTop: "20px",
            }}
          >
            <span
              style={{
                fontFamily: "var(--font-hand)",
                fontSize: "21px",
                fontWeight: 700,
                color: "#475569",
                lineHeight: 1.3,
              }}
            >
              Turn your code, changes and decisions into a living visual workspace.
            </span>
            <svg width="40" height="24" viewBox="0 0 40 24" fill="none" style={{ flexShrink: 0 }}>
              <path
                d="M4 4 Q 20 20, 34 14"
                stroke="#94a3b8"
                strokeWidth="2"
                strokeDasharray="4 3"
                fill="none"
              />
              <polyline points="26 8, 34 14, 28 20" stroke="#94a3b8" strokeWidth="2" fill="none" />
            </svg>
          </div>
        </div>

        {/* ─── 4 Cards in a Row ─── */}
        <div className="features-v3-cards">
          {/* CARD 01: EXPLORE */}
          <div
            style={{
              background: "#eef2ff",
              border: "1.5px solid #c7d2fe",
              borderRadius: "16px",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            <div>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#6366f1",
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                }}
              >
                01 &nbsp; EXPLORE
              </span>
              <h3
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "20px",
                  fontWeight: 800,
                  color: "#0f172a",
                  lineHeight: 1.2,
                  marginTop: "8px",
                  marginBottom: "8px",
                }}
              >
                Understand a codebase
              </h3>
              <p style={{ fontSize: "13px", color: "#64748b", lineHeight: 1.5 }}>
                Ask your agent to map an unfamiliar repository into a visual architecture.
              </p>
            </div>
            {/* Mini node diagram */}
            <div
              style={{
                background: "#ffffff",
                border: "1px solid #c7d2fe",
                borderRadius: "10px",
                padding: "16px",
                flex: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "12px",
                  fontWeight: 600,
                }}
              >
                <div
                  style={{
                    padding: "6px 14px",
                    background: "#e0e7ff",
                    border: "1.5px solid #6366f1",
                    borderRadius: "8px",
                    color: "#3730a3",
                    textAlign: "center",
                    fontSize: "11px",
                  }}
                >
                  Web App<br />(Frontend)
                </div>
                <div style={{ color: "#94a3b8", fontSize: "16px" }}>↓</div>
                <div
                  style={{
                    padding: "6px 14px",
                    background: "#f3e8ff",
                    border: "1.5px solid #a855f7",
                    borderRadius: "8px",
                    color: "#6b21a8",
                    fontSize: "11px",
                  }}
                >
                  API
                </div>
                <div style={{ display: "flex", gap: "8px", alignItems: "flex-start" }}>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
                    <div style={{ color: "#94a3b8", fontSize: "12px" }}>↙</div>
                    <div
                      style={{
                        padding: "5px 10px",
                        background: "#fce7f3",
                        border: "1.5px solid #ec4899",
                        borderRadius: "8px",
                        color: "#831843",
                        fontSize: "10px",
                        fontWeight: 700,
                      }}
                    >
                      Auth Service
                    </div>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "4px" }}>
                    <div style={{ color: "#94a3b8", fontSize: "12px" }}>↘</div>
                    <div
                      style={{
                        padding: "5px 10px",
                        background: "#d1fae5",
                        border: "1.5px solid #10b981",
                        borderRadius: "8px",
                        color: "#065f46",
                        fontSize: "10px",
                        fontWeight: 700,
                      }}
                    >
                      User Service
                    </div>
                  </div>
                </div>
                <div style={{ color: "#94a3b8", fontSize: "16px" }}>↓</div>
                <div
                  style={{
                    padding: "5px 14px",
                    background: "#fee2e2",
                    border: "1.5px solid #ef4444",
                    borderRadius: "8px",
                    color: "#991b1b",
                    fontSize: "11px",
                    fontWeight: 700,
                  }}
                >
                  Database
                </div>
              </div>
            </div>
          </div>

          {/* CARD 02: BUILD */}
          <div
            style={{
              background: "#0f172a",
              border: "1.5px solid #334155",
              borderRadius: "16px",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            <div>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#10b981",
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                }}
              >
                02 &nbsp; BUILD
              </span>
              <h3
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "20px",
                  fontWeight: 800,
                  color: "#f8fafc",
                  lineHeight: 1.2,
                  marginTop: "8px",
                  marginBottom: "8px",
                }}
              >
                Keep architecture in sync
              </h3>
              <p style={{ fontSize: "13px", color: "#94a3b8", lineHeight: 1.5 }}>
                As your code evolves, keep the architecture, decisions and context up to date.
              </p>
            </div>
            {/* Terminal card */}
            <div
              style={{
                background: "#1e293b",
                border: "1px solid #334155",
                borderRadius: "10px",
                padding: "14px",
                flex: 1,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  marginBottom: "10px",
                  color: "#a855f7",
                  fontSize: "12px",
                  fontWeight: 700,
                }}
              >
                🤖 Claude Code (via MCP)
              </div>
              {["Analyzing changes...", "Updating architecture...", "Recording decisions...", "Syncing progress..."].map(
                (item, i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "12px",
                      color: "#e2e8f0",
                      padding: "3px 0",
                    }}
                  >
                    <span
                      style={{
                        width: "16px",
                        height: "16px",
                        background: "#10b981",
                        borderRadius: "50%",
                        display: "grid",
                        placeItems: "center",
                        fontSize: "9px",
                        color: "#fff",
                        flexShrink: 0,
                      }}
                    >
                      ✓
                    </span>
                    {item}
                  </div>
                )
              )}
              <div
                style={{
                  marginTop: "14px",
                  padding: "10px 12px",
                  background: "#0f172a",
                  border: "1px solid #334155",
                  borderRadius: "8px",
                }}
              >
                <div
                  style={{
                    fontSize: "11px",
                    color: "#94a3b8",
                    marginBottom: "6px",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <img src="/logo.png" alt="AN" style={{ width: "14px", height: "14px", borderRadius: "3px" }} />
                  Acute Notes
                </div>
                <div
                  style={{
                    fontSize: "12px",
                    color: "#34d399",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <span style={{ fontSize: "16px" }}>🔄</span> Canvas updated automatically
                </div>
              </div>
            </div>
          </div>

          {/* CARD 03: DEBUG */}
          <div
            style={{
              background: "#fff5f5",
              border: "1.5px solid #fecaca",
              borderRadius: "16px",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            <div>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#ef4444",
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                }}
              >
                03 &nbsp; DEBUG
              </span>
              <h3
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "20px",
                  fontWeight: 800,
                  color: "#0f172a",
                  lineHeight: 1.2,
                  marginTop: "8px",
                  marginBottom: "8px",
                }}
              >
                See the path to the bug
              </h3>
              <p style={{ fontSize: "13px", color: "#64748b", lineHeight: 1.5 }}>
                Turn an investigation into a visual trail instead of keeping everything in your head.
              </p>
            </div>
            {/* Debug flow */}
            <div
              style={{
                background: "#ffffff",
                border: "1px solid #fecaca",
                borderRadius: "10px",
                padding: "14px 8px",
                flex: 1,
                position: "relative",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: "4px",
                  fontSize: "12px",
                  fontWeight: 600,
                  width: "58%",
                }}
              >
                {[
                  { label: "Bug reported", color: "#ef4444", bg: "#fee2e2", isFirst: true },
                  null,
                  { label: "API Gateway", color: "#6366f1", bg: "#e0e7ff" },
                  null,
                  { label: "Auth Service", color: "#f59e0b", bg: "#fef3c7" },
                  null,
                  { label: "Database", color: "#06b6d4", bg: "#cffaff" },
                  null,
                  { label: "Root cause", color: "#ef4444", bg: "#fee2e2", isLast: true },
                ].map((item, i) =>
                  item === null ? (
                    <div key={i} style={{ color: "#94a3b8", fontSize: "14px", lineHeight: 1, paddingLeft: "26px" }}>
                      ↓
                    </div>
                  ) : (
                    <div
                      key={i}
                      style={{
                        padding: "5px 6px",
                        background: item.bg,
                        border: `1.5px solid ${item.color}`,
                        borderRadius: "7px",
                        color: item.color,
                        fontSize: "10px",
                        fontWeight: 700,
                        width: "100%",
                        textAlign: "center",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {item.isFirst && <span style={{ marginRight: "2px" }}>🔴</span>}
                      {item.isLast && <span style={{ marginRight: "2px" }}>✅</span>}
                      {item.label}
                    </div>
                  )
                )}
              </div>
              {/* Handwritten side annotations aligned strictly INSIDE Card 3 */}
              <div
                style={{
                  position: "absolute",
                  right: "6px",
                  top: "38px",
                  fontFamily: "var(--font-hand)",
                  fontSize: "12px",
                  fontWeight: 700,
                  color: "#64748b",
                  lineHeight: 1.15,
                  whiteSpace: "nowrap",
                }}
              >
                Trace the flow ↙
              </div>
              <div
                style={{
                  position: "absolute",
                  right: "6px",
                  top: "135px",
                  fontFamily: "var(--font-hand)",
                  fontSize: "12px",
                  fontWeight: 700,
                  color: "#64748b",
                  lineHeight: 1.15,
                  whiteSpace: "nowrap",
                }}
              >
                See what&apos;s<br />affected ↙
              </div>
            </div>
          </div>

          {/* CARD 04: REVIEW */}
          <div
            style={{
              background: "#faf5ff",
              border: "1.5px solid #e9d5ff",
              borderRadius: "16px",
              padding: "24px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            <div>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#a855f7",
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                }}
              >
                04 &nbsp; REVIEW
              </span>
              <h3
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "20px",
                  fontWeight: 800,
                  color: "#0f172a",
                  lineHeight: 1.2,
                  marginTop: "8px",
                  marginBottom: "8px",
                }}
              >
                Understand AI-generated changes
              </h3>
              <p style={{ fontSize: "13px", color: "#64748b", lineHeight: 1.5 }}>
                See what changed, what it affects, and where you need to look closer.
              </p>
            </div>
            {/* Proposed changes panel */}
            <div
              style={{
                background: "#ffffff",
                border: "1px solid #e9d5ff",
                borderRadius: "10px",
                padding: "12px",
                flex: 1,
              }}
            >
              <div
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#a855f7",
                  marginBottom: "8px",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                🔮 Proposed changes
              </div>
              {[
                { label: "Modified 8 files", a: "+24", r: "−32" },
                { label: "Added 2 services", a: "+342", r: "" },
                { label: "Updated 3 relations", a: "+6", r: "" },
                { label: "Changed database schema", a: "+18", r: "" },
              ].map((row, i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "4px 0",
                    fontSize: "12px",
                    borderBottom: i < 3 ? "1px solid #f3f4f6" : "none",
                  }}
                >
                  <span style={{ color: "#475569" }}>{row.label}</span>
                  <span style={{ display: "flex", gap: "6px" }}>
                    <span style={{ color: "#10b981", fontWeight: 700, fontFamily: "var(--font-mono)" }}>
                      {row.a}
                    </span>
                    {row.r && (
                      <span style={{ color: "#ef4444", fontWeight: 700, fontFamily: "var(--font-mono)" }}>
                        {row.r}
                      </span>
                    )}
                  </span>
                </div>
              ))}
              {/* Affected components */}
              <div
                style={{
                  marginTop: "12px",
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#a855f7",
                  marginBottom: "8px",
                }}
              >
                🏗️ Affected components
              </div>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "6px",
                }}
              >
                {["Web App", "Auth Service", "User Service", "Database"].map((c) => (
                  <span
                    key={c}
                    style={{
                      padding: "3px 8px",
                      background: "#f3e8ff",
                      border: "1px solid #e9d5ff",
                      borderRadius: "6px",
                      fontSize: "11px",
                      fontWeight: 600,
                      color: "#7c3aed",
                    }}
                  >
                    {c}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
