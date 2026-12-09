"use client";

import { useState } from "react";
import { submitWaitlist } from "@/lib/firebase";

interface WaitlistSectionProps {
  icpVariant?: string;
  ctaText?: string;
}

export function WaitlistSection({ icpVariant = "general", ctaText }: WaitlistSectionProps) {
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes("@")) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }

    setLoading(true);
    setErrorMsg("");

    const res = await submitWaitlist(email, icpVariant, notes);
    setLoading(false);

    if (res.success) {
      setSuccess(true);
      setEmail("");
    } else {
      setErrorMsg(res.error ?? "Failed to submit. Please try again.");
    }
  };

  return (
    <section className="waitlist-section" id="waitlist">
      <div className="wrap">
        <div className="waitlist-card-box">
          <span
            className="section-pill-badge"
            style={{ background: "rgba(99, 102, 241, 0.2)", color: "#818cf8" }}
          >
            FREE EARLY ACCESS
          </span>
          <h2>
            Code changes fast.<br />
            <em>Your understanding shouldn&apos;t get left behind.</em>
          </h2>
          <p style={{ color: "#94a3b8", fontSize: "16px", maxWidth: "600px", margin: "0 auto" }}>
            Get early access to Acute Notes. Local-first visual canvas for AI coding workflows.
            No credit card required.
          </p>

          {success ? (
            <div
              style={{
                marginTop: "32px",
                padding: "24px",
                background: "rgba(16, 185, 129, 0.15)",
                border: "1px solid #10b981",
                borderRadius: "12px",
                color: "#10b981",
              }}
            >
              <h3 style={{ fontSize: "20px", fontWeight: 800, marginBottom: "8px" }}>🎉 You&apos;re on the waitlist!</h3>
              <p style={{ color: "#e2e8f0", fontSize: "14px" }}>
                We&apos;ll reach out to you shortly with early access instructions for Acute Notes.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="waitlist-form-wrap">
              <input
                type="email"
                required
                placeholder="Enter your work email..."
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="waitlist-input-field"
              />
              <button
                type="submit"
                disabled={loading}
                className="btn-cta-primary"
                style={{ opacity: loading ? 0.7 : 1 }}
              >
                {loading ? "Submitting..." : ctaText || "Get Free Access →"}
              </button>
            </form>
          )}

          {errorMsg && (
            <p style={{ color: "#f43f5e", fontSize: "13px", marginTop: "12px" }}>{errorMsg}</p>
          )}

          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: "24px",
              fontSize: "12px",
              color: "#64748b",
              marginTop: "32px",
            }}
          >
            <span>🔒 100% Local-first</span>
            <span>⚡ Zero Cloud Account Needed</span>
            <span>🤖 Full MCP Integration</span>
          </div>
        </div>
      </div>
    </section>
  );
}
