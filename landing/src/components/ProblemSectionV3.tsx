"use client";

export function ProblemSectionV3() {
  return (
    <section
      id="problem-v3"
      style={{
        background: "#f8fafc",
        padding: "95px 0",
        borderBottom: "1px solid #e2e8f0",
      }}
    >
      <div className="wrap">
        <div style={{ maxWidth: "620px", marginBottom: "64px" }}>
          <span
            className="section-pill-badge"
            style={{ background: "#fef3c7", color: "#92400e" }}
          >
            THE PROBLEM — TIMELINE VIEW
          </span>
          <h2 className="section-headline">
            Your codebase changes.
            <br />
            Your mental model doesn't.
          </h2>
        </div>

        {/* Vertical Timeline */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 48px 1fr",
            gap: "0",
            maxWidth: "860px",
            margin: "0 auto",
          }}
        >
          {/* Left: Before */}
          <div>
            <div
              style={{
                textAlign: "right",
                paddingRight: "32px",
                paddingBottom: "40px",
              }}
            >
              <div
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  color: "#94a3b8",
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                  marginBottom: "12px",
                }}
              >
                BEFORE AI
              </div>
              <div
                style={{
                  display: "inline-block",
                  padding: "14px 20px",
                  background: "#d1fae5",
                  border: "1.5px solid #10b981",
                  borderRadius: "10px",
                  fontSize: "15px",
                  fontWeight: 700,
                  color: "#065f46",
                }}
              >
                ✓ You understand the architecture
              </div>
            </div>
          </div>

          {/* Center spine */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            <div
              style={{
                width: "2px",
                flex: 1,
                background:
                  "linear-gradient(180deg, #10b981 0%, #f59e0b 50%, #ef4444 100%)",
              }}
            />
          </div>

          {/* Right: empty for first row */}
          <div />

          {/* Row 2 */}
          <div />
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            <div
              style={{
                width: "32px",
                height: "32px",
                borderRadius: "50%",
                background: "#f59e0b",
                display: "grid",
                placeItems: "center",
                color: "#fff",
                fontWeight: 800,
                fontSize: "14px",
                zIndex: 10,
                flexShrink: 0,
              }}
            >
              ⚡
            </div>
            <div
              style={{
                width: "2px",
                flex: 1,
                background: "rgba(245,158,11,0.3)",
              }}
            />
          </div>
          <div style={{ paddingLeft: "32px", paddingBottom: "40px" }}>
            <div
              style={{
                fontSize: "11px",
                fontWeight: 700,
                color: "#94a3b8",
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                marginBottom: "12px",
              }}
            >
              AI-ASSISTED DEVELOPMENT
            </div>
            <div
              style={{
                display: "inline-block",
                padding: "14px 20px",
                background: "#fef3c7",
                border: "1.5px solid #f59e0b",
                borderRadius: "10px",
                fontSize: "15px",
                fontWeight: 700,
                color: "#92400e",
                lineHeight: 1.5,
              }}
            >
              50 prompts · 30 code changes<br />12 files modified
            </div>
          </div>

          {/* Row 3 */}
          <div style={{ paddingRight: "32px", paddingBottom: "40px", textAlign: "right" }}>
            <div
              style={{
                fontSize: "11px",
                fontWeight: 700,
                color: "#94a3b8",
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                marginBottom: "12px",
              }}
            >
              LATER
            </div>
            <div
              style={{
                display: "inline-block",
                padding: "14px 20px",
                background: "#fee2e2",
                border: "1.5px solid #ef4444",
                borderRadius: "10px",
                fontWeight: 700,
                color: "#991b1b",
                fontFamily: "var(--font-hand)",
                fontSize: "20px",
              }}
            >
              "Why is this service calling that one?"
            </div>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            <div
              style={{
                width: "32px",
                height: "32px",
                borderRadius: "50%",
                background: "#ef4444",
                display: "grid",
                placeItems: "center",
                color: "#fff",
                fontWeight: 800,
                fontSize: "14px",
                zIndex: 10,
                flexShrink: 0,
              }}
            >
              😵
            </div>
            <div
              style={{
                width: "2px",
                flex: 1,
                background: "rgba(239,68,68,0.3)",
              }}
            />
          </div>
          <div />

          {/* Row 4: Acute Notes fixes it */}
          <div />
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            <div
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "10px",
                background: "linear-gradient(135deg, #6366f1, #a855f7)",
                display: "grid",
                placeItems: "center",
                zIndex: 10,
                flexShrink: 0,
                boxShadow: "0 0 20px rgba(99,102,241,0.5)",
              }}
            >
              <img
                src="/logo.png"
                alt="Acute Notes"
                style={{ width: "22px", height: "22px", borderRadius: "4px" }}
              />
            </div>
          </div>
          <div style={{ paddingLeft: "32px" }}>
            <div
              style={{
                fontSize: "11px",
                fontWeight: 700,
                color: "#6366f1",
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                marginBottom: "12px",
              }}
            >
              WITH ACUTE NOTES
            </div>
            <div
              style={{
                display: "inline-block",
                padding: "14px 20px",
                background: "#e0e7ff",
                border: "1.5px solid #6366f1",
                borderRadius: "10px",
                fontSize: "15px",
                fontWeight: 700,
                color: "#3730a3",
              }}
            >
              ✓ Your visual context stays with the code.
            </div>
          </div>
        </div>

        <p
          style={{
            textAlign: "center",
            marginTop: "48px",
            fontSize: "17px",
            color: "#64748b",
          }}
        >
          That communicates the product in <strong style={{ color: "#0f172a" }}>5 seconds.</strong>
        </p>
      </div>
    </section>
  );
}
