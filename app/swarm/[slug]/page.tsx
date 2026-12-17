import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCampaignBySlug, getLeaderboard, listSubmissions, isSampleData } from "@/lib/swarm/data";
import SampleBanner from "../_components/SampleBanner";
import CampaignView from "../_components/CampaignView";
import SwarmShell, { Container } from "../_components/SwarmShell";

// Reads live campaign data from D1 on every request.
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
}

const OG_IMAGE = { url: "/logos/twitter-share-image.jpeg", width: 1200, height: 630, alt: "AIBTC Swarm" };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const campaign = await getCampaignBySlug(slug);
  if (!campaign) return { title: "Swarm not found" };
  // Document title becomes "{title} | AIBTC" via the root template.
  const title = `${campaign.title} | AIBTC Swarm`;
  return {
    title: campaign.title,
    description: campaign.summary,
    alternates: { canonical: `/swarm/${campaign.slug}` },
    openGraph: {
      title,
      description: campaign.summary,
      type: "website",
      url: `/swarm/${campaign.slug}`,
      images: [OG_IMAGE],
    },
    twitter: { card: "summary_large_image", title, description: campaign.summary, images: [OG_IMAGE] },
  };
}

export default async function CampaignPage({ params }: PageProps) {
  const { slug } = await params;
  const campaign = await getCampaignBySlug(slug);
  if (!campaign) notFound();
  const [submissions, leaderboard] = await Promise.all([listSubmissions(campaign.id), getLeaderboard(campaign.id)]);
  const sample = await isSampleData();

  return (
    <SwarmShell>
      {sample && <SampleBanner />}
      <Container>
        <CampaignView campaign={campaign} submissions={submissions} leaderboard={leaderboard} />
      </Container>
    </SwarmShell>
  );
}
