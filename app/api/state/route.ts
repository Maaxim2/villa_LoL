import { getChampions } from "@/lib/ddragon";
import { NextRequest, NextResponse } from "next/server";
import { publicView } from "@/lib/state";
import { syncAll } from "@/lib/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const me = req.nextUrl.searchParams.get("me") ?? undefined;
  const state = await syncAll(false);
  return NextResponse.json(publicView(state, me, (await getChampions()).version));
}
