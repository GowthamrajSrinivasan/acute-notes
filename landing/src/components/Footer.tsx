"use client";

import Link from "next/link";
import { DEFAULT_LANDING_DATA } from "@/config/landingConfig";

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="wrap footer-inner">
        <Link href="/" className="brand-logo" style={{ fontSize: "16px" }}>
          <img
            src="/logo.png"
            alt="Acute Notes Logo"
            style={{ width: "24px", height: "24px", objectFit: "contain", borderRadius: "4px" }}
          />
          <span>{DEFAULT_LANDING_DATA.brand.name}</span>
        </Link>
        <div>Code changes fast. Your understanding shouldn&apos;t get left behind.</div>
        <div>© 2026 Acute Notes. All rights reserved.</div>
      </div>
    </footer>
  );
}
