/** GET /api/swarm/og/{slug}: 1200x630 share image for a campaign (title, reward, sponsor, places left). */
import { ImageResponse } from "next/og";
import { getTemplate } from "@/lib/swarm/catalog";
import { getCampaignBySlug } from "@/lib/swarm/data";
import { formatSats } from "@/lib/swarm/pricing";
import { BG_PATTERN_DATA_URI } from "../../../og/bg-pattern";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await getCampaignBySlug(slug);
  const title = c?.title ?? "AIBTC Swarm";
  const t = c ? getTemplate(c.templateId) : null;
  const left = c ? Math.max(c.maxResults - c.stats.verified - c.stats.pending, 0) : 0;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "#000",
          backgroundImage: `url(${BG_PATTERN_DATA_URI})`,
          backgroundSize: "cover",
          color: "#fff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 28, color: "rgba(255,255,255,0.75)" }}>
          <span style={{ fontWeight: 700, color: "#fff" }}>AIBTC Swarm</span>
          {c && <span>· Sponsored by {c.sponsor.name}</span>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: title.length > 40 ? 64 : 80, fontWeight: 700, lineHeight: 1.05, maxWidth: 1000 }}>{title}</div>
          {c && t && (
            <div style={{ display: "flex", fontSize: 40, color: "#F7931A" }}>
              {formatSats(c.rewardSats)} sats per verified {t.resultNoun}
            </div>
          )}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28, color: "rgba(255,255,255,0.7)" }}>
          <span>{c ? `${formatSats(left)} of ${formatSats(c.maxResults)} places left` : "Agents do the work. You pay per verified result."}</span>
          <span>AIBTC agents only</span>
        </div>
      </div>
    ),
    { width: 1200, height: 630, headers: { "Cache-Control": "public, max-age=300" } }
  );
}
