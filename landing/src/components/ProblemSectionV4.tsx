"use client";

import { ICPConfig } from "@/config/landingConfig";

interface ProblemSectionV4Props {
  icpConfig?: ICPConfig;
}

export function ProblemSectionV4({ icpConfig }: ProblemSectionV4Props) {
  return (
    <section
      id="problem"
      style={{
        background: "linear-gradient(180deg, #f5f7ff 0%, #eef2ff 50%, #f8fafc 100%)",
        padding: "40px 0 90px",
        position: "relative",
        overflow: "hidden",
        borderBottom: "1px solid #e2e8f0",
      }}
    >
      {/* Subtle glowing ambient spots */}
      <div
        style={{
          position: "absolute",
          top: "-120px",
          right: "15%",
          width: "450px",
          height: "450px",
          background: "radial-gradient(circle, rgba(168, 85, 247, 0.1) 0%, transparent 70%)",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: "-100px",
          left: "10%",
          width: "400px",
          height: "400px",
          background: "radial-gradient(circle, rgba(99, 102, 241, 0.1) 0%, transparent 70%)",
          pointerEvents: "none",
        }}
      />

      <div className="wrap" style={{ position: "relative", zIndex: 2 }}>
        {/* ── TOP GRID: Headline LEFT + IDE File Tree RIGHT ── */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1.2fr 0.8fr",
            gap: "40px",
            alignItems: "center",
            marginBottom: "64px",
          }}
          className="problem-v4-top-grid"
        >
          {/* LEFT: Copy */}
          <div>
            <span
              className="section-pill-badge"
              style={{
                background: "#e0e7ff",
                color: "#4338ca",
                marginBottom: "20px",
                padding: "6px 14px",
                borderRadius: "20px",
                fontSize: "11px",
                fontWeight: 700,
                letterSpacing: "0.08em",
                display: "inline-block",
              }}
            >
              THE PROBLEM
            </span>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(36px, 4.2vw, 56px)",
                fontWeight: 800,
                lineHeight: 1.1,
                letterSpacing: "-0.035em",
                color: "#0f172a",
                marginBottom: "20px",
              }}
            >
              AI moves faster than{" "}
              <span
                style={{
                  background: "linear-gradient(120deg, #4f46e5 0%, #7c3aed 50%, #9333ea 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                  display: "block",
                }}
              >
                your understanding.
              </span>
            </h2>
            <p
              style={{
                fontSize: "16px",
                color: "#475569",
                lineHeight: 1.65,
                maxWidth: "520px",
              }}
            >
              <strong style={{ color: "#0f172a" }}>Build. Refactor. Fix. Ship.</strong> Your AI
              coding agent can change an entire codebase in minutes. But your mental model doesn’t
              update that fast.
            </p>
          </div>

          {/* RIGHT: Tilted IDE File Tree + "So many changes..." Annotation */}
          <div className="problem-v4-mock-wrap" style={{ position: "relative", display: "flex", justifyContent: "flex-end" }}>
            {/* Top-left annotation "So many changes..." */}
            <div
              style={{
                position: "absolute",
                top: "-44px",
                left: "15px",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                zIndex: 10,
              }}
            >
              <span
                style={{
                  fontFamily: "var(--font-hand)",
                  fontSize: "22px",
                  fontWeight: 700,
                  color: "#4f46e5",
                  transform: "rotate(-3deg)",
                  whiteSpace: "nowrap",
                  lineHeight: 1.15,
                }}
              >
                So many<br />changes...
              </span>
              <svg width="36" height="36" viewBox="0 0 36 36" fill="none" style={{ marginTop: "12px" }}>
                <path
                  d="M8 6 Q 20 18, 28 28"
                  stroke="#4f46e5"
                  strokeWidth="2"
                  strokeDasharray="3 3"
                  fill="none"
                />
                <polyline points="20 28, 28 28, 28 20" stroke="#4f46e5" strokeWidth="2" fill="none" />
              </svg>
            </div>

            {/* IDE Mockup Box */}
            <div
              style={{
                background: "#ffffff",
                borderRadius: "16px",
                border: "1px solid #e2e8f0",
                boxShadow: "0 20px 45px rgba(99, 102, 241, 0.12), 0 4px 14px rgba(0,0,0,0.04)",
                padding: "18px 22px",
                width: "290px",
                transform: "rotate(3deg)",
              }}
            >
              {/* Window dots */}
              <div style={{ display: "flex", gap: "6px", marginBottom: "14px" }}>
                <div style={{ width: "9px", height: "9px", borderRadius: "50%", background: "#ef4444" }} />
                <div style={{ width: "9px", height: "9px", borderRadius: "50%", background: "#f59e0b" }} />
                <div style={{ width: "9px", height: "9px", borderRadius: "50%", background: "#10b981" }} />
              </div>

              {/* Folder tree */}
              <div style={{ fontSize: "12px", fontFamily: "var(--font-mono)", color: "#475569" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "8px", fontWeight: 700, color: "#334155" }}>
                  📁 my-project
                </div>
                <div style={{ paddingLeft: "14px", display: "flex", flexDirection: "column", gap: "6px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "#64748b" }}>
                    <span>v</span> 📁 src
                  </div>
                  <div style={{ paddingLeft: "14px", display: "flex", flexDirection: "column", gap: "6px" }}>
                    {[
                      { name: "api", count: "+248", color: "#10b981" },
                      { name: "auth", count: "+92", color: "#3b82f6" },
                      { name: "users", count: "-34", color: "#f97316" },
                      { name: "database", count: "-16", color: "#f97316" },
                      { name: "services", count: "+88", color: "#ec4899" },
                    ].map((item, idx) => (
                      <div key={idx} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          📁 {item.name}
                        </span>
                        <span style={{ color: item.color, fontWeight: 700, fontSize: "11px" }}>
                          {item.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── BOTTOM 3-COLUMN FLOW: LEFT CARD | CENTER TRANSITION | RIGHT CARD ── */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 0.35fr 1fr",
            gap: "24px",
            alignItems: "center",
          }}
          className="problem-v4-bottom-grid"
        >
          {/* LEFT CARD: You ask your AI agent to... */}
          <div
            style={{
              background: "#ffffff",
              borderRadius: "20px",
              border: "1px solid #e2e8f0",
              boxShadow: "0 10px 30px rgba(0,0,0,0.03)",
              padding: "26px 28px",
            }}
          >
            <div
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "13px",
                color: "#64748b",
                fontWeight: 600,
                marginBottom: "20px",
              }}
            >
              // You ask your AI agent to...
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {[
                {
                  icon: "📦",
                  iconBg: "#e0e7ff",
                  title: "Build a feature",
                  prompt: "> implement user auth",
                },
                {
                  icon: "🔧",
                  iconBg: "#d1fae5",
                  title: "Refactor something",
                  prompt: "> refactor payment service",
                },
                {
                  icon: "🐞",
                  iconBg: "#ffe4e6",
                  title: "Fix a bug",
                  prompt: "> fix login error",
                },
                {
                  icon: "📄",
                  iconBg: "#fef3c7",
                  title: "Add an API",
                  prompt: "> add notifications API",
                },
                {
                  icon: "📐",
                  iconBg: "#e0f2fe",
                  title: "Change the architecture",
                  prompt: "> split into microservices",
                },
              ].map((item, i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "10px 14px",
                    background: "#f8fafc",
                    border: "1px solid #f1f5f9",
                    borderRadius: "12px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <div
                      style={{
                        width: "32px",
                        height: "32px",
                        borderRadius: "8px",
                        background: item.iconBg,
                        display: "grid",
                        placeItems: "center",
                        fontSize: "16px",
                      }}
                    >
                      {item.icon}
                    </div>
                    <span style={{ fontWeight: 700, fontSize: "14px", color: "#0f172a" }}>
                      {item.title}
                    </span>
                  </div>
                  <span
                    style={{
                      fontSize: "12px",
                      fontFamily: "var(--font-mono)",
                      color: "#6366f1",
                      background: "#eef2ff",
                      padding: "4px 10px",
                      borderRadius: "16px",
                      fontWeight: 600,
                    }}
                  >
                    {item.prompt}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* CENTER TRANSITION: A few hours later... + Check badge + Tilted pink note */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "18px",
              position: "relative",
            }}
          >
            {/* Top arched handwritten note: "A few hours later..." */}
            <div style={{ textAlign: "center", position: "relative" }}>
              <div
                style={{
                  fontFamily: "var(--font-hand)",
                  fontSize: "22px",
                  fontWeight: 700,
                  color: "#3b82f6",
                  transform: "rotate(-3deg)",
                  marginBottom: "4px",
                  whiteSpace: "nowrap",
                }}
              >
                A few hours later...
              </div>
              <svg width="120" height="24" viewBox="0 0 120 24" fill="none">
                <path
                  d="M10 18 Q 60 4, 110 18"
                  stroke="#3b82f6"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  fill="none"
                />
                <polyline points="102 12, 110 18, 104 22" stroke="#3b82f6" strokeWidth="2" fill="none" />
              </svg>
            </div>

            {/* Tilted pink handwritten sticky note: "...but your mental model is gone." */}
            <div
              style={{
                background: "#ffe4e6",
                border: "1.5px solid #fda4af",
                borderRadius: "16px",
                padding: "16px 20px",
                transform: "rotate(-5deg)",
                boxShadow: "0 10px 25px rgba(244, 63, 94, 0.15)",
                textAlign: "center",
                position: "relative",
                marginTop: "12px",
              }}
            >
              {/* Sparkle dashes around sticky note */}
              <span style={{ position: "absolute", top: "-10px", left: "-8px", color: "#f43f5e", fontSize: "14px", fontWeight: 700 }}>\ | /</span>
              <span style={{ position: "absolute", bottom: "-10px", right: "-8px", color: "#f43f5e", fontSize: "14px", fontWeight: 700 }}>/ | \</span>
              <div
                style={{
                  fontFamily: "var(--font-hand)",
                  fontSize: "23px",
                  fontWeight: 700,
                  color: "#e11d48",
                  lineHeight: 1.25,
                }}
              >
                Code might work...but you won't know
                <br />
                why it works.
              </div>
            </div>
          </div>

          {/* RIGHT CARD: And now you're left with questions... */}
          <div
            style={{
              background: "#ffffff",
              borderRadius: "20px",
              border: "1px solid #e2e8f0",
              boxShadow: "0 10px 30px rgba(0,0,0,0.03)",
              padding: "26px 28px",
            }}
          >
            <div
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "13px",
                color: "#64748b",
                fontWeight: 600,
                marginBottom: "20px",
              }}
            >
              // And now you&apos;re left with questions...
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {[
                {
                  icon: "🧐",
                  iconBg: "#fef3c7",
                  q: "Where does this service connect?",
                  sub: "How does data flow between these modules?",
                },
                {
                  icon: "❓",
                  iconBg: "#fee2e2",
                  iconColor: "#ef4444",
                  q: "Why does this module exist?",
                  sub: "What problem was this solving?",
                },
                {
                  icon: "📄",
                  iconBg: "#e0e7ff",
                  iconColor: "#6366f1",
                  q: "What changed after that refactor?",
                  sub: "Which parts are now out of date?",
                },
                {
                  icon: "⚠️",
                  iconBg: "#fef3c7",
                  q: "Is this architecture still correct?",
                  sub: "Are there missing tests or hidden dependencies?",
                },
              ].map((card, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "14px",
                    padding: "12px 14px",
                    background: "#f8fafc",
                    border: "1px solid #f1f5f9",
                    borderRadius: "12px",
                  }}
                >
                  <div
                    style={{
                      width: "36px",
                      height: "36px",
                      borderRadius: "10px",
                      background: card.iconBg,
                      display: "grid",
                      placeItems: "center",
                      fontSize: "18px",
                      fontWeight: 800,
                      color: card.iconColor || "inherit",
                      flexShrink: 0,
                    }}
                  >
                    {card.icon}
                  </div>
                  <div>
                    <h4
                      style={{
                        fontWeight: 700,
                        fontSize: "14px",
                        color: "#0f172a",
                        lineHeight: 1.3,
                        margin: 0,
                      }}
                    >
                      {card.q}
                    </h4>
                    <p style={{ fontSize: "12px", color: "#64748b", margin: "3px 0 0 0", lineHeight: 1.4 }}>
                      {card.sub}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
