"use client";

const CARDS = [
  {
    step: "01",
    mode: "Explore",
    headline: "Understand a codebase",
    body: "Ask your agent to map an unfamiliar repository into a visual architecture. See how everything connects without reading 40 files.",
    color: "#6366f1",
    bg: "#eef2ff",
    visual: (
      <div style={{ fontFamily: "var(--font-mono)", fontSize: "12px", lineHeight: 1.8, color: "#3730a3" }}>
        <div style={{ marginBottom: "4px" }}>Repo</div>
        <div style={{ marginLeft: "16px", color: "#6366f1" }}>↓</div>
        <div style={{ marginLeft: "16px" }}>🌐 Web App → 🔌 API → 🔧 Services</div>
        <div style={{ marginLeft: "92px", color: "#6366f1" }}>↓</div>
        <div style={{ marginLeft: "92px" }}>🗄️ Database</div>
      </div>
    ),
  },
  {
    step: "02",
    mode: "Build",
    headline: "Keep architecture in sync",
    body: "As your AI agent makes changes, Acute Notes keeps the canvas connected. Your diagrams never go stale.",
    color: "#10b981",
    bg: "#d1fae5",
    visual: (
      <div style={{ fontFamily: "var(--font-mono)", fontSize: "12px", lineHeight: 1.8, color: "#065f46" }}>
        <div>📝 Code change</div>
        <div style={{ marginLeft: "16px", color: "#10b981" }}>↓ MCP</div>
        <div>🖼️ Canvas update</div>
        <div style={{ marginLeft: "16px", color: "#10b981" }}>↓</div>
        <div>✓ Always in sync</div>
      </div>
    ),
  },
  {
    step: "03",
    mode: "Debug",
    headline: "See the path to the bug",
    body: "Turn a messy investigation into a visual trail. Symptom → affected service → root cause. Share it with your team.",
    color: "#f43f5e",
    bg: "#fee2e2",
    visual: (
      <div style={{ fontFamily: "var(--font-mono)", fontSize: "12px", lineHeight: 1.8, color: "#991b1b" }}>
        <div>🐛 Bug report</div>
        <div style={{ marginLeft: "16px", color: "#f43f5e" }}>↓</div>
        <div style={{ marginLeft: "0" }}>🔌 API</div>
        <div style={{ marginLeft: "16px", color: "#f43f5e" }}>↓</div>
        <div>🔑 Auth</div>
        <div style={{ marginLeft: "16px", color: "#f43f5e" }}>↓</div>
        <div>✅ Root cause</div>
      </div>
    ),
  },
  {
    step: "04",
    mode: "Review",
    headline: "Understand AI-generated changes",
    body: "Before merging AI code, see what it actually touched. Affected services, dependencies, missing tests, architecture changes.",
    color: "#f59e0b",
    bg: "#fef3c7",
    visual: (
      <div style={{ fontFamily: "var(--font-mono)", fontSize: "12px", lineHeight: 1.8, color: "#92400e" }}>
        <div>🤖 AI change</div>
        <div style={{ marginLeft: "16px", color: "#f59e0b" }}>↓</div>
        <div>📁 Affected files</div>
        <div style={{ marginLeft: "16px", color: "#f59e0b" }}>↓</div>
        <div>🔧 Services</div>
        <div style={{ marginLeft: "16px", color: "#f59e0b" }}>↓</div>
        <div>🏗️ Architecture</div>
      </div>
    ),
  },
];

export function FeaturesSectionV2() {
  return (
    <section
      id="features-v2"
      style={{
        background: "#f8fafc",
        padding: "95px 0",
        borderBottom: "1px solid #e2e8f0",
      }}
    >
      <div className="wrap">
        <div style={{ maxWidth: "720px", marginBottom: "64px" }}>
          <span
            className="section-pill-badge"
            style={{ background: "#e0e7ff", color: "#4338ca" }}
          >
            WHAT YOU CAN DO — V2
          </span>
          <h2 className="section-headline">
            Give your AI agent
            <br />
            a visual workspace.
          </h2>
          <p style={{ fontSize: "17px", color: "#64748b", lineHeight: 1.6 }}>
            From exploring a codebase to debugging a messy change — keep the important context visible.
          </p>
        </div>

        {/* 4 Large Cards in 2×2 grid */}
        <div className="features-v2-grid">

          {CARDS.map((card) => (
            <div
              key={card.step}
              style={{
                background: "#ffffff",
                border: `1.5px solid ${card.color}22`,
                borderRadius: "16px",
                padding: "32px",
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "28px",
                alignItems: "start",
                transition: "transform 0.2s, box-shadow 0.2s",
                cursor: "default",
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLDivElement).style.transform = "translateY(-4px)";
                (e.currentTarget as HTMLDivElement).style.boxShadow = "0 16px 40px rgba(0,0,0,0.08)";
                (e.currentTarget as HTMLDivElement).style.borderColor = card.color;
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLDivElement).style.transform = "none";
                (e.currentTarget as HTMLDivElement).style.boxShadow = "none";
                (e.currentTarget as HTMLDivElement).style.borderColor = `${card.color}22`;
              }}
            >
              {/* Left: Copy */}
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    marginBottom: "16px",
                  }}
                >
                  <span
                    style={{
                      padding: "3px 10px",
                      background: card.bg,
                      color: card.color,
                      borderRadius: "20px",
                      fontSize: "11px",
                      fontWeight: 700,
                      letterSpacing: "0.06em",
                    }}
                  >
                    {card.step} — {card.mode}
                  </span>
                </div>
                <h3
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "22px",
                    fontWeight: 800,
                    color: "#0f172a",
                    letterSpacing: "-0.02em",
                    marginBottom: "12px",
                    lineHeight: 1.2,
                  }}
                >
                  {card.headline}
                </h3>
                <p
                  style={{
                    fontSize: "14px",
                    color: "#64748b",
                    lineHeight: 1.6,
                  }}
                >
                  {card.body}
                </p>
              </div>

              {/* Right: Mini Visual */}
              <div
                style={{
                  background: card.bg,
                  borderRadius: "10px",
                  padding: "20px",
                  minHeight: "130px",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                {card.visual}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
