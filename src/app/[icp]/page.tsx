import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { ProblemSection } from "@/components/ProblemSection";
import { SolutionSection } from "@/components/SolutionSection";
import { FeaturesSection } from "@/components/FeaturesSection";
import { McpSection } from "@/components/McpSection";
import { ComparisonTable } from "@/components/ComparisonTable";
import { WaitlistSection } from "@/components/WaitlistSection";
import { Footer } from "@/components/Footer";
import { ICP_VARIANTS } from "@/config/landingConfig";
import { notFound } from "next/navigation";

export function generateStaticParams() {
  return Object.keys(ICP_VARIANTS)
    .filter((slug) => slug !== "general")
    .map((icp) => ({ icp }));
}

export default async function ICPPage({ params }: { params: Promise<{ icp: string }> }) {
  const { icp } = await params;
  const config = ICP_VARIANTS[icp];

  if (!config) {
    notFound();
  }

  return (
    <main>
      <Header ctaText={config.ctaText} />
      <Hero icpConfig={config} />
      <ProblemSection icpConfig={config} />
      <SolutionSection icpConfig={config} />
      <FeaturesSection />
      <McpSection />
      <ComparisonTable />
      <WaitlistSection icpVariant={config.slug} ctaText={config.ctaText} />
      <Footer />
    </main>
  );
}
