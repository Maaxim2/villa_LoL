import { NextRequest, NextResponse } from "next/server";
import { probeBuilds } from "@/lib/builds";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Debug: what the stats source answers for a champion. */
export async function GET(req: NextRequest) {
  const champ = req.nextUrl.searchParams.get("champ") ?? "Ahri";
  const raw = req.nextUrl.searchParams.get("args");
  try {
    return NextResponse.json(await probeBuilds(champ, raw ? JSON.parse(raw) : undefined));
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 502 });
  }
}
