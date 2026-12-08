/**
 * Same-origin copy of a Riot art, so the browser can read its pixels (WebGL holograms, emblem cropping). Read-only.
 * kind=splash|loading: Data Dragon champion art; kind=rank: the official ranked emblem (Community Dragon).
 */
const KINDS = { splash: "splash", loading: "loading", rank: "rank" } as const;
const RANKS = new Set(["iron", "bronze", "silver", "gold", "platinum", "emerald", "diamond", "master", "grandmaster", "challenger"]);
const CDRAGON_RANK = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-emblem";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get("id") ?? "";
  const kind = KINDS[(url.searchParams.get("kind") ?? "splash") as keyof typeof KINDS];
  if (!kind || !/^[A-Za-z0-9]{1,32}$/.test(id)) return new Response("bad request", { status: 400 });
  if (kind === "rank" && !RANKS.has(id)) return new Response("bad request", { status: 400 });
  const src = kind === "rank" ? `${CDRAGON_RANK}/emblem-${id}.png` : `https://ddragon.leagueoflegends.com/cdn/img/champion/${kind}/${id}_0.jpg`;
  const r = await fetch(src).catch(() => undefined);
  if (!r?.ok || !r.body) return new Response("not found", { status: 404 });
  return new Response(r.body, {
    headers: { "content-type": kind === "rank" ? "image/png" : "image/jpeg", "cache-control": "public, max-age=86400, s-maxage=2592000, immutable" },
  });
}
