"use client";

import { ICPConfig, DEFAULT_LANDING_DATA } from "@/config/landingConfig";

interface ProblemSectionProps {
  icpConfig?: ICPConfig;
}

export function ProblemSection({ icpConfig }: ProblemSectionProps) {
  const headline =
    icpConfig?.problemHeadline || "AI can change your code faster than you can understand it.";

  return (
    <section className="problem-section" id="problem">
      <div className="wrap">
        <span className="section-pill-badge">THE PROBLEM</span>
        <h2 className="section-headline">{headline}</h2>
        <p style={{ color: "#64748b", fontSize: "16px", marginBottom: "8px" }}>
          You ask your coding agent to:
        </p>

        <div className="problem-grid">
          {/* Left Column: Tasks List */}
          <div className="task-list">
            {DEFAULT_LANDING_DATA.problemList.map((item, idx) => (
              <div key={idx} className="task-item">
                <span>{item.icon}</span>
                <span>{item.text}</span>
              </div>
            ))}
          </div>

          {/* Center Column: Handwritten Pink Badge & Arrow Annotation */}
          <div className="arrow-annotation-center">
            <svg width="120" height="40" viewBox="0 0 120 40" fill="none" style={{ margin: "0 auto" }}>
              <path
                d="M10 30 Q 60 5, 110 20"
                stroke="#94a3b8"
                strokeWidth="2"
                strokeDasharray="4 4"
                fill="none"
              />
              <polyline points="102 12, 110 20, 104 26" stroke="#94a3b8" strokeWidth="2" fill="none" />
            </svg>
            <div style={{ fontFamily: "var(--font-hand)", fontSize: "22px", color: "#475569" }}>
              A few hours later, the code works...
            </div>
            <div className="handwritten-pink-badge">...but your mental model is gone.</div>
          </div>

          {/* Right Column: Question Cards Stack */}
          <div className="question-cards-stack">
            {DEFAULT_LANDING_DATA.problemQuestions.map((q, idx) => (
              <div key={idx} className="question-card">
                <span className="q-icon">{q.icon}</span>
                <span>{q.question}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
