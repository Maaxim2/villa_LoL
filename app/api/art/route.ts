/**
 * Same-origin copy of a Riot art, so the browser can read its pixels (WebGL holograms, emblem cropping). Read-only.
 * kind=profile: the player's summoner icon already used on the map pins.
 */
const KINDS = { splash: "splash", loading: "loading", rank: "rank", profile: "profile" } as const;
const RANKS = new Set(["iron", "bronze", "silver", "gold", "platinum", "emerald", "diamond", "master", "grandmaster", "challenger"]);
const CDRAGON_RANK = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-emblem";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get("id") ?? "";
  const kind = url.searchParams.get("kind") ?? "splash";
  if (!Object.hasOwn(KINDS, kind) || !/^[A-Za-z0-9]{1,32}$/.test(id)) return new Response("bad request", { status: 400 });
  if (kind === "rank" && !RANKS.has(id)) return new Response("bad request", { status: 400 });
  const version = url.searchParams.get("v") ?? "";
  if (kind === "profile" && (!/^\d{1,8}$/.test(id) || !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(version))) {
    return new Response("bad request", { status: 400 });
  }
  const cdn = "https://ddragon.leagueoflegends.com/cdn";
  const src = kind === "rank" ? `${CDRAGON_RANK}/emblem-${id}.png`
    : kind === "profile" ? `${cdn}/${version}/img/profileicon/${id}.png`
    : `${cdn}/img/champion/${kind}/${id}_0.jpg`;
  const r = await fetch(src).catch(() => undefined);
  if (!r?.ok || !r.body) return new Response("not found", { status: 404 });
  return new Response(r.body, {
    headers: { "content-type": kind === "rank" || kind === "profile" ? "image/png" : "image/jpeg", "cache-control": "public, max-age=86400, s-maxage=2592000, immutable" },
  });
}
