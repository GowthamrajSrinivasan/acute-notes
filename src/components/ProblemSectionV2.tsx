"use client";

import { ICPConfig } from "@/config/landingConfig";

interface ProblemSectionV2Props {
  icpConfig?: ICPConfig;
}

export function ProblemSectionV2({ icpConfig }: ProblemSectionV2Props) {
  return (
    <section
      id="problem"
      style={{
        background: "#ffffff",
        padding: "90px 0 80px",
        borderBottom: "1px solid #e2e8f0",
      }}
    >
      <div className="wrap">

        {/* ─── Top Row: Headline LEFT + Chat Mockups RIGHT ─── */}
        <div className="problem-v2-top-grid">
          {/* LEFT: Badge + Headline + body */}
          <div>
            <span
              className="section-pill-badge"
              style={{ background: "#e0e7ff", color: "#4338ca", marginBottom: "20px" }}
            >
              THE PROBLEM
            </span>
            <h2 className="problem-v2-headline">
              AI moves faster than{" "}
              <span
                style={{
                  background: "linear-gradient(120deg, #6366f1 0%, #a855f7 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                  display: "block",
                }}
              >
                your understanding.
              </span>
            </h2>
            <p style={{ fontSize: "16px", color: "#475569", lineHeight: 1.65, maxWidth: "400px" }}>
              <strong style={{ color: "#0f172a" }}>Build. Refactor. Fix. Ship.</strong> Your AI coding agent can
              change an entire codebase in minutes. But your mental model doesn&apos;t update that fast.
            </p>
          </div>

          {/* RIGHT: Stacked flow — User bubble -> "A few hours later..." -> Agent card */}
          <div className="problem-v2-chat-grid">
            {/* User message bubble */}
            <div
              style={{
                background: "#0f172a",
                borderRadius: "12px",
                padding: "14px 18px",
                display: "flex",
                alignItems: "flex-start",
                gap: "10px",
              }}
            >
              <div
                style={{
                  width: "28px",
                  height: "28px",
                  borderRadius: "50%",
                  background: "#6366f1",
                  display: "grid",
                  placeItems: "center",
                  flexShrink: 0,
                  fontSize: "13px",
                }}
              >
                👤
              </div>
              <p style={{ color: "#e2e8f0", fontSize: "13px", lineHeight: 1.5, margin: 0 }}>
                <strong style={{ color: "#a5b4fc" }}>You:</strong> Add user authentication, refactor the API and update
                the database schema.
              </p>
            </div>

            {/* "A few hours later…" annotation */}
            <div className="problem-v2-annotation-1">
              ⏳ A few hours later...
            </div>

            {/* Agent response card */}
            <div
              style={{
                background: "#1e293b",
                borderRadius: "12px",
                padding: "16px 18px",
              }}
            >
              <p style={{ color: "#94a3b8", fontSize: "12px", marginBottom: "10px" }}>
                Agent: I&apos;ll implement this for you…
              </p>
              {[
                "Modified 12 files",
                "Added 3 new services",
                "Updated database schema",
                "Deployed successfully",
              ].map((item, i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "4px 0",
                    fontSize: "13px",
                    color: "#e2e8f0",
                  }}
                >
                  <span
                    style={{
                      width: "18px",
                      height: "18px",
                      background: "#10b981",
                      borderRadius: "50%",
                      display: "grid",
                      placeItems: "center",
                      fontSize: "9px",
                      flexShrink: 0,
                      color: "#fff",
                    }}
                  >
                    ✓
                  </span>
                  {item}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ─── Handwritten annotation in RED ─── */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            marginBottom: "24px",
            marginTop: "48px",
          }}
        >
          <span
            style={{
              fontFamily: "var(--font-hand)",
              fontSize: "24px",
              fontWeight: 700,
              color: "#e11d48",
              whiteSpace: "nowrap",
            }}
          >
            Wait.. how does this actually work ??
          </span>
          <svg width="56" height="28" viewBox="0 0 56 28" fill="none" style={{ flexShrink: 0 }}>
            <path
              d="M4 6 Q 28 22, 52 14"
              stroke="#e11d48"
              strokeWidth="2"
              strokeDasharray="4 3"
              fill="none"
            />
            <polyline points="44 8, 52 14, 46 20" stroke="#e11d48" strokeWidth="2" fill="none" />
          </svg>
        </div>

        {/* ─── 4 Question Cards in a Row ─── */}
        <div className="problem-v2-cards-grid">
          {[
            {
              icon: "🔗",
              iconBg: "#e0e7ff",
              q: "Where does this service connect?",
              sub: "How does data flow between these modules?",
            },
            {
              icon: "❓",
              iconBg: "#fee2e2",
              q: "Why does this module exist?",
              sub: "What problem was this solving?",
            },
            {
              icon: "📄",
              iconBg: "#fef3c7",
              q: "What changed after that refactor?",
              sub: "Which parts are now out of date?",
            },
            {
              icon: "⚠️",
              iconBg: "#fce7f3",
              q: "Is this architecture still correct?",
              sub: "Are there missing tests or hidden dependencies?",
            },
          ].map((card, idx) => (
            <div
              key={idx}
              className="problem-v2-card"
            >
              <div
                style={{
                  width: "36px",
                  height: "36px",
                  background: card.iconBg,
                  borderRadius: "8px",
                  display: "grid",
                  placeItems: "center",
                  fontSize: "18px",
                  marginBottom: "12px",
                  flexShrink: 0,
                }}
              >
                {card.icon}
              </div>
              <p
                style={{
                  fontWeight: 700,
                  fontSize: "15px",
                  color: "#0f172a",
                  lineHeight: 1.3,
                  marginBottom: "6px",
                }}
              >
                {card.q}
              </p>
              <p style={{ fontSize: "13px", color: "#94a3b8", lineHeight: 1.5 }}>{card.sub}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
