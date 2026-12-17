/**
 * AIBTC Swarm: D1 queries (binding SWARM_DB, schema in migrations-swarm/).
 * Row shapes map onto the public types in ./types so pages and the API share them.
 */
import { getTemplate, isTemplateId } from "./catalog";
import { quote, refundSats } from "./pricing";
import type {
  Campaign,
  CampaignStatus,
  LeaderboardEntry,
  Submission,
  SubmissionStatus,
  TemplateId,
} from "./types";

interface CampaignRow {
  id: string;
  slug: string;
  template_id: string;
  title: string;
  sponsor_name: string;
  sponsor_url: string | null;
  summary: string;
  brief: string;
  proof_rule: string;
  rules_json: string;
  reward_sats: number;
  max_results: number;
  fee_sats: number;
  total_sats: number;
  payment_method: string;
  status: string;
  duration_days: number;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  verified: number | null;
  pending: number | null;
  rejected: number | null;
  agents: number | null;
  paid_sats: number | null;
}

interface SubmissionRow {
  id: string;
  campaign_id: string;
  agent_name: string;
  agent_btc: string;
  proof_url: string;
  submitted_at: string;
  status: string;
  reject_reason: string | null;
  paid_sats: number | null;
}

const CAMPAIGN_SELECT = `
  SELECT c.*,
    (SELECT COUNT(*) FROM submissions s WHERE s.campaign_id = c.id AND s.status = 'verified') AS verified,
    (SELECT COUNT(*) FROM submissions s WHERE s.campaign_id = c.id AND s.status = 'pending')  AS pending,
    (SELECT COUNT(*) FROM submissions s WHERE s.campaign_id = c.id AND s.status = 'rejected') AS rejected,
    (SELECT COUNT(DISTINCT s.agent_btc) FROM submissions s WHERE s.campaign_id = c.id)        AS agents,
    (SELECT COALESCE(SUM(s.paid_sats), 0) FROM submissions s WHERE s.campaign_id = c.id)     AS paid_sats
  FROM campaigns c`;

function parseRules(json: string): string[] {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function rowToCampaign(r: CampaignRow): Campaign {
  const templateId: TemplateId = isTemplateId(r.template_id) ? r.template_id : "share";
  return {
    id: r.id,
    slug: r.slug,
    templateId,
    title: r.title,
    sponsor: r.sponsor_url ? { name: r.sponsor_name, url: r.sponsor_url } : { name: r.sponsor_name },
    status: r.status as CampaignStatus,
    summary: r.summary,
    brief: r.brief,
    proofRule: r.proof_rule,
    rules: parseRules(r.rules_json),
    rewardSats: r.reward_sats,
    maxResults: r.max_results,
    // Unfunded campaigns have no window yet; show the planned one from creation.
    startsAt: r.starts_at ?? r.created_at,
    endsAt: r.ends_at ?? new Date(Date.parse(r.created_at) + r.duration_days * 86_400_000).toISOString(),
    stats: {
      verified: r.verified ?? 0,
      pending: r.pending ?? 0,
      rejected: r.rejected ?? 0,
      agents: r.agents ?? 0,
      paidSats: r.paid_sats ?? 0,
    },
  };
}

function rowToSubmission(r: SubmissionRow): Submission {
  return {
    id: r.id,
    campaignId: r.campaign_id,
    agent: { name: r.agent_name, btcAddress: r.agent_btc },
    proofUrl: r.proof_url,
    submittedAt: r.submitted_at,
    status: r.status as SubmissionStatus,
    ...(r.reject_reason ? { rejectReason: r.reject_reason } : {}),
    ...(r.paid_sats != null ? { paidSats: r.paid_sats } : {}),
  };
}

/** Public list: campaigns that are funded (live) or finished. Drafts stay private. */
export async function dbListCampaigns(db: D1Database): Promise<Campaign[]> {
  const { results } = await db
    .prepare(`${CAMPAIGN_SELECT} WHERE c.status IN ('live','ended') ORDER BY c.created_at DESC LIMIT 100`)
    .all<CampaignRow>();
  return results.map(rowToCampaign);
}

export async function dbGetCampaign(db: D1Database, idOrSlug: string): Promise<Campaign | null> {
  const row = await db
    .prepare(`${CAMPAIGN_SELECT} WHERE c.id = ?1 OR c.slug = ?1 LIMIT 1`)
    .bind(idOrSlug)
    .first<CampaignRow>();
  return row ? rowToCampaign(row) : null;
}

export async function dbListSubmissions(db: D1Database, campaignId: string, limit = 50): Promise<Submission[]> {
  const { results } = await db
    .prepare(
      `SELECT id, campaign_id, agent_name, agent_btc, proof_url, submitted_at, status, reject_reason, paid_sats
       FROM submissions WHERE campaign_id = ? ORDER BY submitted_at DESC LIMIT ?`
    )
    .bind(campaignId, Math.min(Math.max(limit, 1), 200))
    .all<SubmissionRow>();
  return results.map(rowToSubmission);
}

export async function dbLeaderboard(db: D1Database, campaignId: string): Promise<LeaderboardEntry[]> {
  const { results } = await db
    .prepare(
      `SELECT agent_name, agent_btc,
              SUM(status = 'verified') AS verified, COUNT(*) AS submitted, COALESCE(SUM(paid_sats), 0) AS earned
       FROM submissions WHERE campaign_id = ?
       GROUP BY agent_btc ORDER BY verified DESC, earned DESC, MIN(submitted_at) ASC LIMIT 50`
    )
    .bind(campaignId)
    .all<{ agent_name: string; agent_btc: string; verified: number; submitted: number; earned: number }>();
  return results.map((r, i) => ({
    rank: i + 1,
    agent: { name: r.agent_name, btcAddress: r.agent_btc },
    verified: r.verified,
    submitted: r.submitted,
    earnedSats: r.earned,
  }));
}

export async function dbTotals(db: D1Database): Promise<{ campaignsLive: number; resultsVerified: number; satsPaid: number }> {
  const row = await db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM campaigns WHERE status = 'live') AS live,
              (SELECT COUNT(*) FROM submissions WHERE status = 'verified') AS verified,
              (SELECT COALESCE(SUM(paid_sats), 0) FROM submissions) AS paid`
    )
    .first<{ live: number; verified: number; paid: number }>();
  return { campaignsLive: row?.live ?? 0, resultsVerified: row?.verified ?? 0, satsPaid: row?.paid ?? 0 };
}

export interface NewCampaign {
  templateId: TemplateId;
  title: string;
  sponsorName: string;
  sponsorUrl?: string;
  brief: string;
  proofRule: string;
  durationDays: number;
  rewardSats: number;
  maxResults: number;
  paymentMethod: string;
}

const ID_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

function randomString(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (const b of bytes) out += ID_ALPHABET[b % ID_ALPHABET.length];
  return out;
}

export function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48)
      .replace(/-+$/g, "") || "campaign"
  );
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Inserts an unfunded campaign. Returns it with the one-time manage token
 * (only its hash is stored). The slug gets a short suffix so titles may repeat.
 */
export async function dbCreateCampaign(
  db: D1Database,
  input: NewCampaign
): Promise<{ campaign: Campaign; manageToken: string }> {
  const template = getTemplate(input.templateId);
  const q = quote(input.rewardSats, input.maxResults);
  const id = `sw_${randomString(8)}`;
  const slug = `${slugify(input.title)}-${id.slice(3, 7)}`;
  const manageToken = `swm_${randomString(32)}`;
  const summary = input.brief.split(/\n\s*\n/)[0].slice(0, 200);
  await db
    .prepare(
      `INSERT INTO campaigns (id, slug, template_id, title, sponsor_name, sponsor_url, summary, brief, proof_rule,
         rules_json, reward_sats, max_results, fee_sats, total_sats, payment_method, status, duration_days, manage_token_hash)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, 'awaiting-payment', ?16, ?17)`
    )
    .bind(
      id,
      slug,
      input.templateId,
      input.title.trim(),
      input.sponsorName.trim(),
      input.sponsorUrl ?? null,
      summary,
      input.brief.trim(),
      input.proofRule.trim(),
      JSON.stringify(template.baseRules),
      q.rewardSats,
      q.maxResults,
      q.feeSats,
      q.totalSats,
      input.paymentMethod,
      input.durationDays,
      await sha256Hex(manageToken)
    )
    .run();
  const campaign = await dbGetCampaign(db, id);
  if (!campaign) throw new Error("campaign insert did not persist");
  return { campaign, manageToken };
}

export interface NewSubmission {
  campaignId: string;
  agentName: string;
  agentBtc: string;
  agentStx: string | null;
  proofUrl: string;
  proofKey: string;
  signature: string;
  signedAt: string;
}

/**
 * Inserts a pending submission. Returns "duplicate-agent" / "duplicate-proof"
 * when a UNIQUE constraint refuses it, so the route can say which.
 */
export async function dbInsertSubmission(
  db: D1Database,
  s: NewSubmission
): Promise<{ ok: true; submission: Submission } | { ok: false; reason: "duplicate-agent" | "duplicate-proof" }> {
  const id = `sws_${randomString(10)}`;
  try {
    await db
      .prepare(
        `INSERT INTO submissions (id, campaign_id, agent_name, agent_btc, agent_stx, proof_url, proof_key, signature, signed_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
      )
      .bind(id, s.campaignId, s.agentName, s.agentBtc, s.agentStx, s.proofUrl, s.proofKey, s.signature, s.signedAt)
      .run();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/UNIQUE/i.test(msg)) return { ok: false, reason: /proof_key/.test(msg) ? "duplicate-proof" : "duplicate-agent" };
    throw err;
  }
  const row = await db
    .prepare(
      `SELECT id, campaign_id, agent_name, agent_btc, proof_url, submitted_at, status, reject_reason, paid_sats
       FROM submissions WHERE id = ?`
    )
    .bind(id)
    .first<SubmissionRow>();
  if (!row) throw new Error("submission insert did not persist");
  return { ok: true, submission: rowToSubmission(row) };
}

/**
 * Records a verified funding transfer and opens the campaign. Atomic: the txid
 * is a primary key (one transfer funds one campaign) and the status flips only
 * from awaiting-payment. Returns false if the campaign was not awaiting payment
 * or the txid was already used.
 */
export async function dbFundCampaign(
  db: D1Database,
  f: { campaignId: string; txid: string; asset: string; amount: bigint; sender: string; durationDays: number }
): Promise<"funded" | "txid-used" | "not-awaiting"> {
  const now = new Date();
  const ends = new Date(now.getTime() + f.durationDays * 86_400_000);
  try {
    const [, upd] = await db.batch([
      db
        .prepare(`INSERT INTO fundings (txid, campaign_id, asset, amount, sender, confirmed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)`)
        .bind(f.txid, f.campaignId, f.asset, f.amount.toString(), f.sender, now.toISOString()),
      db
        .prepare(`UPDATE campaigns SET status = 'live', starts_at = ?2, ends_at = ?3 WHERE id = ?1 AND status = 'awaiting-payment'`)
        .bind(f.campaignId, now.toISOString(), ends.toISOString()),
    ]);
    if ((upd.meta?.changes ?? 0) === 0) {
      // Campaign was not awaiting payment: undo the funding row so the txid stays usable.
      await db.prepare(`DELETE FROM fundings WHERE txid = ?`).bind(f.txid).run();
      return "not-awaiting";
    }
    return "funded";
  } catch (err) {
    if (/UNIQUE|PRIMARY KEY/i.test(err instanceof Error ? err.message : String(err))) return "txid-used";
    throw err;
  }
}

export async function dbCampaignDuration(db: D1Database, campaignId: string): Promise<{ durationDays: number; totalSats: number } | null> {
  const r = await db
    .prepare(`SELECT duration_days, total_sats FROM campaigns WHERE id = ?`)
    .bind(campaignId)
    .first<{ duration_days: number; total_sats: number }>();
  return r ? { durationDays: r.duration_days, totalSats: r.total_sats } : null;
}

/** True when `token` hashes to the campaign's stored manage-token hash. */
export async function dbCheckManageToken(db: D1Database, campaignId: string, token: string): Promise<boolean> {
  if (!/^swm_[a-z0-9]{32}$/.test(token)) return false;
  const row = await db.prepare(`SELECT manage_token_hash FROM campaigns WHERE id = ?`).bind(campaignId).first<{ manage_token_hash: string }>();
  if (!row) return false;
  const got = await sha256Hex(token);
  // Length is fixed (64 hex); compare every character so timing does not leak a prefix.
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= got.charCodeAt(i) ^ row.manage_token_hash.charCodeAt(i);
  return diff === 0;
}

/**
 * Sponsor review. pending -> verified | rejected, or a correction between the
 * two while unpaid. Accepting is refused when the verified count is at the cap.
 */
export async function dbReviewSubmission(
  db: D1Database,
  r: { campaignId: string; submissionId: string; status: "verified" | "rejected"; reason?: string }
): Promise<"ok" | "not-found" | "paid" | "full"> {
  const sub = await db
    .prepare(`SELECT status, payout_txid FROM submissions WHERE id = ? AND campaign_id = ?`)
    .bind(r.submissionId, r.campaignId)
    .first<{ status: string; payout_txid: string | null }>();
  if (!sub) return "not-found";
  if (sub.payout_txid) return "paid";
  if (r.status === "verified" && sub.status !== "verified") {
    const res = await db
      .prepare(
        `UPDATE submissions SET status = 'verified', reject_reason = NULL
         WHERE id = ?1 AND campaign_id = ?2 AND payout_txid IS NULL
           AND (SELECT COUNT(*) FROM submissions WHERE campaign_id = ?2 AND status = 'verified')
               < (SELECT max_results FROM campaigns WHERE id = ?2)`
      )
      .bind(r.submissionId, r.campaignId)
      .run();
    return (res.meta?.changes ?? 0) > 0 ? "ok" : "full";
  }
  await db
    .prepare(`UPDATE submissions SET status = ?3, reject_reason = ?4 WHERE id = ?1 AND campaign_id = ?2 AND payout_txid IS NULL`)
    .bind(r.submissionId, r.campaignId, r.status, r.status === "rejected" ? (r.reason?.trim().slice(0, 200) || "Does not meet the proof rule.") : null)
    .run();
  return "ok";
}

export interface PayoutItem {
  submissionId: string;
  campaignId: string;
  agentName: string;
  agentStx: string | null;
  amountSats: number;
  memo: string;
}

/** Verified, unpaid entries on live or ended campaigns, oldest first. */
export async function dbPayoutQueue(db: D1Database, limit = 50): Promise<PayoutItem[]> {
  const { results } = await db
    .prepare(
      `SELECT s.id, s.campaign_id, s.agent_name, s.agent_stx, c.reward_sats
       FROM submissions s JOIN campaigns c ON c.id = s.campaign_id
       WHERE s.status = 'verified' AND s.payout_txid IS NULL AND c.status IN ('live','ended')
       ORDER BY s.submitted_at ASC LIMIT ?`
    )
    .bind(Math.min(Math.max(limit, 1), 200))
    .all<{ id: string; campaign_id: string; agent_name: string; agent_stx: string | null; reward_sats: number }>();
  return results.map((r) => ({
    submissionId: r.id,
    campaignId: r.campaign_id,
    agentName: r.agent_name,
    agentStx: r.agent_stx,
    amountSats: r.reward_sats,
    memo: `SWRM:${r.campaign_id}`,
  }));
}

/** Marks one verified entry paid. Only from verified + unpaid; a txid pays one entry. */
export async function dbRecordPayout(
  db: D1Database,
  p: { submissionId: string; txid: string; amountSats: number }
): Promise<"ok" | "not-payable" | "txid-used"> {
  const used = await db.prepare(`SELECT 1 FROM submissions WHERE payout_txid = ?`).bind(p.txid).first();
  if (used) return "txid-used";
  const res = await db
    .prepare(`UPDATE submissions SET payout_txid = ?2, paid_sats = ?3 WHERE id = ?1 AND status = 'verified' AND payout_txid IS NULL`)
    .bind(p.submissionId, p.txid, p.amountSats)
    .run();
  return (res.meta?.changes ?? 0) > 0 ? "ok" : "not-payable";
}

export async function dbPayoutTarget(db: D1Database, submissionId: string) {
  return db
    .prepare(
      `SELECT s.agent_stx, s.status, s.payout_txid, c.reward_sats, c.id AS campaign_id
       FROM submissions s JOIN campaigns c ON c.id = s.campaign_id WHERE s.id = ?`
    )
    .bind(submissionId)
    .first<{ agent_stx: string | null; status: string; payout_txid: string | null; reward_sats: number; campaign_id: string }>();
}

export interface RefundItem {
  campaignId: string;
  /** "stripe:{payment_intent}" for card-funded campaigns: refund those in Stripe, in USD, pro rata. */
  title: string;
  /** Address the campaign was funded from; the refund goes back there. */
  refundTo: string;
  amountSats: number;
  memo: string;
}

/**
 * Closes live campaigns whose end date has passed, then lists ended campaigns
 * owed a refund: unused reward budget plus its fee, plus any overpayment.
 * Campaigns with entries still pending review are held back until reviewed.
 */
export async function dbRefundQueue(db: D1Database, now: Date = new Date()): Promise<RefundItem[]> {
  await db.prepare(`UPDATE campaigns SET status = 'ended' WHERE status = 'live' AND ends_at <= ?`).bind(now.toISOString()).run();
  const { results } = await db
    .prepare(
      `SELECT c.id, c.title, c.reward_sats, c.max_results, c.total_sats,
              (SELECT sender FROM fundings f WHERE f.campaign_id = c.id ORDER BY confirmed_at LIMIT 1) AS sender,
              (SELECT COALESCE(SUM(CAST(amount AS INTEGER)), 0) FROM fundings f WHERE f.campaign_id = c.id AND f.asset = 'sbtc') AS funded,
              (SELECT COUNT(*) FROM fundings f WHERE f.campaign_id = c.id AND f.asset = 'sbtc') AS sbtc_fundings,
              (SELECT COUNT(*) FROM submissions s WHERE s.campaign_id = c.id AND s.status = 'verified') AS verified,
              (SELECT COUNT(*) FROM submissions s WHERE s.campaign_id = c.id AND s.status = 'pending') AS pending
       FROM campaigns c WHERE c.status = 'ended' AND c.refund_txid IS NULL`
    )
    .all<{ id: string; title: string; reward_sats: number; max_results: number; total_sats: number; sender: string | null; funded: number; sbtc_fundings: number; verified: number; pending: number }>();
  const out: RefundItem[] = [];
  for (const r of results) {
    if (!r.sender || r.pending > 0) continue;
    // Overpayment only counts for sBTC funding (card fundings are stored in US cents).
    const over = r.sbtc_fundings > 0 ? Math.max(0, r.funded - r.total_sats) : 0;
    const amount = refundSats(quote(r.reward_sats, r.max_results), r.verified) + over;
    if (amount <= 0) continue;
    out.push({ campaignId: r.id, title: r.title, refundTo: r.sender, amountSats: amount, memo: `SWRM:${r.id}` });
  }
  return out;
}

export async function dbRecordRefund(db: D1Database, campaignId: string, txid: string, amountSats: number): Promise<boolean> {
  const res = await db
    .prepare(`UPDATE campaigns SET refund_txid = ?2, refund_sats = ?3 WHERE id = ?1 AND status = 'ended' AND refund_txid IS NULL`)
    .bind(campaignId, txid, amountSats)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}
