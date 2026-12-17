/**
 * Data access for AIBTC Swarm pages. Everything returns mock data today; the
 * signatures are what a real API client must satisfy, so pages never import
 * lib/swarm/mock.ts directly.
 */
import { AGENTS_AVAILABLE, CAMPAIGNS, LEADERBOARDS, SUBMISSIONS } from "./mock";
import type { Campaign, LeaderboardEntry, PlatformStats, Submission } from "./types";

export async function listCampaigns(): Promise<Campaign[]> {
  return CAMPAIGNS;
}

export async function getCampaignBySlug(slug: string): Promise<Campaign | null> {
  return CAMPAIGNS.find((c) => c.slug === slug) ?? null;
}

/** Newest first. */
export async function listSubmissions(campaignId: string, limit = 50): Promise<Submission[]> {
  return SUBMISSIONS.filter((s) => s.campaignId === campaignId)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
    .slice(0, limit);
}

export async function getLeaderboard(campaignId: string): Promise<LeaderboardEntry[]> {
  return LEADERBOARDS[campaignId] ?? [];
}

export async function getPlatformStats(): Promise<PlatformStats> {
  const campaigns = await listCampaigns();
  return {
    agentsAvailable: AGENTS_AVAILABLE,
    campaignsLive: campaigns.filter((c) => c.status === "live").length,
    resultsVerified: campaigns.reduce((n, c) => n + c.stats.verified, 0),
    satsPaid: campaigns.reduce((n, c) => n + c.stats.paidSats, 0),
  };
}
