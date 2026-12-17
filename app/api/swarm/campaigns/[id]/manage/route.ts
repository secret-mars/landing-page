/**
 * GET /api/swarm/campaigns/{id}/manage  (Authorization: Bearer swm_...)
 * Sponsor view: the campaign, its payment memo and every submission.
 */
import { NextResponse } from "next/server";
import { paymentMemo } from "@/lib/swarm/catalog";
import { dbCheckManageToken, dbGetCampaign, dbListSubmissions } from "@/lib/swarm/db";
import { swarmDb } from "@/lib/swarm/data";
import { bearer } from "@/lib/swarm/auth";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await swarmDb();
  if (!db) return NextResponse.json({ error: "Swarm storage is not configured on this deployment." }, { status: 503 });
  try {
    if (!(await dbCheckManageToken(db, id, bearer(req)))) {
      return NextResponse.json({ error: "This manage link is not valid for this campaign." }, { status: 401 });
    }
    const campaign = await dbGetCampaign(db, id);
    if (!campaign) return NextResponse.json({ error: "Campaign not found." }, { status: 404 });
    const submissions = await dbListSubmissions(db, id, 200);
    return NextResponse.json(
      { campaign, memo: paymentMemo(id), submissions },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch {
    return NextResponse.json({ error: "Campaign storage is unavailable right now. Try again shortly." }, { status: 503 });
  }
}
