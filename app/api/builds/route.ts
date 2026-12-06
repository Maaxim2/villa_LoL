import { NextRequest, NextResponse } from "next/server";
import { getBuilds, probeBuilds } from "@/lib/builds";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Top builds of a champion (?champ=Ahri). ?probe=1 shows the stats server's raw answer. */
export async function GET(req: NextRequest) {
  const champ = req.nextUrl.searchParams.get("champ") ?? "Ahri";
  try {
    if (req.nextUrl.searchParams.get("probe")) {
      const raw = req.nextUrl.searchParams.get("args");
      return NextResponse.json(await probeBuilds(champ, raw ? JSON.parse(raw) : undefined));
    }
    return NextResponse.json(await getBuilds(champ));
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 502 });
  }
}
