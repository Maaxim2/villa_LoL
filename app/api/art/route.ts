/** Same-origin copy of a Data Dragon champion art, so WebGL can read its pixels (hologram effects). Read-only. */
const KINDS = { splash: "splash", loading: "loading" } as const;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get("id") ?? "";
  const kind = KINDS[(url.searchParams.get("kind") ?? "splash") as keyof typeof KINDS];
  if (!kind || !/^[A-Za-z0-9]{1,32}$/.test(id)) return new Response("bad request", { status: 400 });
  const r = await fetch(`https://ddragon.leagueoflegends.com/cdn/img/champion/${kind}/${id}_0.jpg`);
  if (!r.ok || !r.body) return new Response("not found", { status: 404 });
  return new Response(r.body, {
    headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400, s-maxage=2592000, immutable" },
  });
}
