"use client";

import Link from "next/link";
import { DEFAULT_LANDING_DATA } from "@/config/landingConfig";

interface HeaderProps {
  ctaText?: string;
}

export function Header({ ctaText = "Get Free Access →" }: HeaderProps) {
  return (
    <header className="site-header">
      <div className="wrap header-inner">
        <Link href="/" className="brand-logo">
          <img
            src="/logo.png"
            alt="Acute Notes Logo"
            style={{ width: "32px", height: "32px", objectFit: "contain", borderRadius: "6px" }}
          />
          <span>{DEFAULT_LANDING_DATA.brand.name}</span>
        </Link>
        <nav className="nav-menu">
          {DEFAULT_LANDING_DATA.navLinks.map((link, idx) => (
            <a key={idx} href={link.href} className="nav-link">
              {link.label}
            </a>
          ))}
        </nav>
        <a href="#waitlist" className="btn-cta-primary">
          {ctaText}
        </a>
      </div>
    </header>
  );
}
