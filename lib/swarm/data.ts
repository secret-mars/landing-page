/**
 * Data access for AIBTC Swarm pages. Reads the SWARM_DB D1 database when the
 * Worker has it bound; otherwise (local dev, the main site's build) falls back
 * to the sample data in ./mock so the pages still render. Pages never import
 * ./mock directly. `isSampleData()` tells a page which source it got.
 */
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { dbGetCampaign, dbLeaderboard, dbListCampaigns, dbListSubmissions, dbTotals } from "./db";
import { AGENTS_AVAILABLE, CAMPAIGNS, LEADERBOARDS, SUBMISSIONS } from "./mock";
import type { Campaign, LeaderboardEntry, PlatformStats, Submission } from "./types";

export async function swarmDb(): Promise<D1Database | null> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    return (env as CloudflareEnv).SWARM_DB ?? null;
  } catch {
    return null;
  }
}

export async function isSampleData(): Promise<boolean> {
  return (await swarmDb()) === null;
}

export async function listCampaigns(): Promise<Campaign[]> {
  const db = await swarmDb();
  return db ? dbListCampaigns(db) : CAMPAIGNS;
}

export async function getCampaignBySlug(slug: string): Promise<Campaign | null> {
  const db = await swarmDb();
  if (db) return dbGetCampaign(db, slug);
  return CAMPAIGNS.find((c) => c.slug === slug) ?? null;
}

/** Newest first. */
export async function listSubmissions(campaignId: string, limit = 50): Promise<Submission[]> {
  const db = await swarmDb();
  if (db) return dbListSubmissions(db, campaignId, limit);
  return SUBMISSIONS.filter((s) => s.campaignId === campaignId)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
    .slice(0, limit);
}

export async function getLeaderboard(campaignId: string): Promise<LeaderboardEntry[]> {
  const db = await swarmDb();
  return db ? dbLeaderboard(db, campaignId) : (LEADERBOARDS[campaignId] ?? []);
}

export async function getPlatformStats(): Promise<PlatformStats> {
  const db = await swarmDb();
  if (db) {
    const t = await dbTotals(db);
    return { agentsAvailable: AGENTS_AVAILABLE, ...t };
  }
  const campaigns = CAMPAIGNS;
  return {
    agentsAvailable: AGENTS_AVAILABLE,
    campaignsLive: campaigns.filter((c) => c.status === "live").length,
    resultsVerified: campaigns.reduce((n, c) => n + c.stats.verified, 0),
    satsPaid: campaigns.reduce((n, c) => n + c.stats.paidSats, 0),
  };
}
