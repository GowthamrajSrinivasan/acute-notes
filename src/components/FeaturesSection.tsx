"use client";

import { DEFAULT_LANDING_DATA } from "@/config/landingConfig";

export function FeaturesSection() {
  return (
    <section className="features-section" id="features">
      <div className="wrap">
        <span className="section-pill-badge" style={{ background: "#fef3c7", color: "#92400e" }}>
          WHAT YOU CAN DO
        </span>
        <h2 className="section-headline">Built for the new way of coding.</h2>
        <p style={{ fontSize: "16px", color: "#64748b" }}>
          From exploring a new codebase to debugging complex issues — keep your understanding visual and up to date.
        </p>

        <div className="features-grid">
          {DEFAULT_LANDING_DATA.features.map((feat) => {
            const iconClass =
              feat.color === "purple"
                ? "icon-purple"
                : feat.color === "teal"
                ? "icon-teal"
                : feat.color === "pink"
                ? "icon-pink"
                : feat.color === "blue"
                ? "icon-blue"
                : "icon-orange";

            return (
              <div key={feat.id} className="feature-card">
                <div className={`feature-icon-box ${iconClass}`}>{feat.icon}</div>
                <h3>{feat.title}</h3>
                <p>{feat.detail}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
