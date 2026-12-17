import { parseVisit } from "@/lib/voyage";
import { publishVisit } from "@/lib/voyage-server";

export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return new Response(null, { status: 403 });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return new Response(null, { status: 415 });
  }
  if (Number(request.headers.get("content-length")) > 2048) return new Response(null, { status: 413 });
  const body = await request.text();
  if (body.length > 2048) return new Response(null, { status: 413 });
  let packet: unknown;
  try { packet = JSON.parse(body); } catch { return new Response(null, { status: 400 }); }
  const visit = parseVisit(packet);
  if (!visit) return new Response(null, { status: 400 });
  const result = await publishVisit(visit);
  if (result === "unknown") return new Response(null, { status: 403 });
  if (result === "occupied") return new Response(null, { status: 409 });
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
