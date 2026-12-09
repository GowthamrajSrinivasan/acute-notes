"use client";

import { DEFAULT_LANDING_DATA } from "@/config/landingConfig";

export function ComparisonTable() {
  return (
    <section className="comparison-section" id="comparison">
      <div className="wrap">
        <span className="section-pill-badge" style={{ background: "#f3e8ff", color: "#6b21a8" }}>
          Why Acute is best for Developers
        </span>
        <h2 className="section-headline">Why Acute Notes?</h2>
        <p style={{ fontSize: "16px", color: "#64748b" }}>
          Traditional visual tools desynchronize from code immediately. Acute Notes keeps your AI agent and architecture canvas connected.
        </p>

        <div className="table-wrapper">
          <table className="comp-table">
            <thead>
              <tr>
                <th>Capability</th>
                <th className="highlight-col">▲ Acute Notes (MCP Canvas)</th>
                <th>Miro / Excalidraw</th>
                <th>Mermaid.js</th>
                <th>Static READMEs / Docs</th>
              </tr>
            </thead>
            <tbody>
              {DEFAULT_LANDING_DATA.comparisonMatrix.map((row, idx) => (
                <tr key={idx}>
                  <td style={{ fontWeight: 700, color: "#1e293b" }}>{row.capability}</td>
                  <td className="highlight-col">{row.acuteNotes}</td>
                  <td>{row.miro}</td>
                  <td>{row.mermaid}</td>
                  <td>{row.staticDocs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
