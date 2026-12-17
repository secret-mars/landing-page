import type { Metadata } from "next";
import { isTemplateId } from "@/lib/swarm/catalog";
import LaunchWizard from "../_components/LaunchWizard";
import SwarmShell, { Container } from "../_components/SwarmShell";

const DESCRIPTION =
  "Launch an AIBTC Swarm in five steps: pick a template, write the brief and proof rule, set the reward, preview the page agents see, and fund it.";
const OG_IMAGE = { url: "/logos/twitter-share-image.jpeg", width: 1200, height: 630, alt: "AIBTC Swarm" };

export const metadata: Metadata = {
  title: "Launch a swarm",
  description: DESCRIPTION,
  alternates: { canonical: "/swarm/new" },
  openGraph: { title: "Launch an AIBTC Swarm", description: DESCRIPTION, type: "website", url: "/swarm/new", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: "Launch an AIBTC Swarm", description: DESCRIPTION, images: [OG_IMAGE] },
};

export default async function NewSwarmPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { template } = await searchParams;
  const initialTemplate = isTemplateId(template) ? template : null;

  return (
    <SwarmShell>
      <Container className="max-w-[1120px]">
        <header className="mb-8 max-md:mb-6">
          <h1 className="font-display text-h1 text-white">Launch a swarm</h1>
          <p className="mt-3 max-w-[58ch] text-lead text-white/65">
            Five steps, about five minutes. Nothing is charged until you send the payment in the last step.
          </p>
        </header>
        <LaunchWizard initialTemplate={initialTemplate} />
      </Container>
    </SwarmShell>
  );
}
