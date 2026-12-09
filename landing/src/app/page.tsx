"use client";

import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { ProblemSectionV4 } from "@/components/ProblemSectionV4";
import { FeaturesSectionV3 } from "@/components/FeaturesSectionV3";
import { SolutionSection } from "@/components/SolutionSection";
import { McpSection } from "@/components/McpSection";
import { ComparisonTable } from "@/components/ComparisonTable";
import { WaitlistSection } from "@/components/WaitlistSection";
import { Footer } from "@/components/Footer";
import { ICP_VARIANTS } from "@/config/landingConfig";

export default function Home() {
  const config = ICP_VARIANTS.general;

  return (
    <main>
      <Header ctaText={config.ctaText} />
      <Hero icpConfig={config} />
      <ProblemSectionV4 icpConfig={config} />
      <SolutionSection icpConfig={config} />
      <FeaturesSectionV3 />
      <McpSection />
      <ComparisonTable />
      <WaitlistSection icpVariant={config.slug} ctaText={config.ctaText} />
      <Footer />
    </main>
  );
}
