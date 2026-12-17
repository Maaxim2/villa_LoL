import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/voyage/route";
import { GET } from "../app/api/art/route";
import { kvGet } from "../lib/store";
import { parseVisit, VISIT_TTL, type Visit, type VoyagePose } from "../lib/voyage";
import { publishVisit } from "../lib/voyage-server";
import { partyMembers, sameCompanions } from "../app/map/explore/companions";

vi.mock("../lib/store", () => ({
  kvGet: vi.fn(async () => ({ players: ["A", "B", "C", "D", "E", "F"].map(puuid => ({ puuid })) })),
  presenceStore: async () => ({}),
}));
const pose: VoyagePose = { x: 274, y: 8.3, z: 862, facing: 0, space: "land", region: "bilgewater", stance: "ground" };
const frame = (me: string, seq = 1, extra: Partial<Visit> = {}): Visit =>
  ({ me, session: "test-session-" + me, seq, pose, ...extra });
const post = (packet: unknown, headers: HeadersInit = {}) => POST(new Request("http://localhost/api/voyage", {
  method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(packet),
}));

describe("multiplayer exploration", () => {
  it("ignores duplicate presence results without hiding a pose, message or expiry", () => {
    const b={puuid:"B",pose};
    const signal={id:"hi",kind:"say" as const,text:"Salut",remaining:1200};
    const c={puuid:"C",pose,signal};
    expect(sameCompanions([],[])).toBe(true);
    expect(sameCompanions([b,c],[{...c,signal:{...signal,remaining:100}},b])).toBe(true);
    for (const change of [{x:pose.x+.001},{y:pose.y+3},{z:pose.z-1},{facing:.1},
      {region:"ionia"},{space:"zaun"},{stance:"flight" as const}]) {
      expect(sameCompanions([b,c],[{...b,pose:{...pose,...change}},c])).toBe(false);
    }
    expect(sameCompanions([b,c],[b,{...c,signal:undefined}])).toBe(false);
    expect(sameCompanions([b,c],[b,{...c,signal:{...signal,text:"Encore"}}])).toBe(false);
    expect(sameCompanions([b,c],[b,{...c,signal:{...signal,id:"hi2"}}])).toBe(false);
    expect(sameCompanions([b,c],[b])).toBe(false);
  });

  it("orders the group by profile and lets each simultaneous invitation be dismissed independently", () => {
    const profiles = ["A", "B", "C"].map(puuid => ({ puuid, name: puuid }));
    const peers = ["C", "B", "A", "unknown"].map(puuid => ({
      puuid, pose, signal: { id: puuid + "1", kind: "invite" as const, to: "A", remaining: 1500 },
    }));
    const visible = (dismissed: Record<string, string>) => partyMembers("A", profiles, peers, dismissed)
      .filter(m => m.signal).map(m => m.puuid);
    expect(visible({})).toEqual(["B", "C"]);
    expect(visible({ B: "B1" })).toEqual(["C"]);
    expect(visible({ B: "B1", C: "C1" })).toEqual([]);
    peers[0].signal.id = "C2";
    expect(visible({ B: "B1", C: "C1" })).toEqual(["C"]);
    expect(partyMembers(undefined, profiles, peers, {})).toEqual([]);
  });

  it("only accepts plausible positions, known gestures and short, plain messages", () => {
    const visit = frame("A");
    const message = { kind: "say", id: "m1", text: "  Coucou\nMax !  ", remaining: 1500 };
    const safe = parseVisit({ ...visit, xp: 9999, name: "invented", signal: { ...message, html: "x" } });
    expect(safe).toEqual({ ...visit, signal: { ...message, text: "Coucou Max !" } });
    for (const change of [{ x: null }, { y: Infinity }, { z: -400 }, { facing: "2" }, { region: "villa" },
      { space: "sea" }, { space: "__proto__" }, { stance: "swim" }, { stance: ["air"] }]) {
      expect(parseVisit({ ...visit, pose: { ...pose, ...change } })).toBeUndefined();
    }
    for (const bad of [{ text: " " }, { text: "b".repeat(73) }, { kind: "toString" }, { remaining: 999999 }, { kind: "invite", to: "A" }]) {
      expect(parseVisit({ ...visit, signal: { ...message, ...bad } })).toBeUndefined();
    }
    expect(parseVisit({ ...visit, leave: true, signal: message })?.pose).toBeUndefined();
  });

  it("hides private fields and expires old positions and signals even when the owner goes offline", async () => {
    const start = 10_000;
    await publishVisit(frame("A", 1, { signal: { id: "hi", kind: "wave", remaining: 3000 } }), start);
    expect(await publishVisit(frame("B"), start + 50)).toEqual([
      { puuid: "A", pose, signal: { id: "hi", kind: "wave", remaining: 2950 } },
    ]);
    expect(await publishVisit(frame("B", 2), start + 3001)).toEqual([{ puuid: "A", pose }]);
    expect(await publishVisit(frame("B", 3), start + VISIT_TTL)).toEqual([]);
  });

  it("limits speech to nearby players in the same room and delivers invitations across rooms only to their target", async () => {
    const t = 50_000;
    const room = { ...pose, space: "door-120-95" };
    await publishVisit(frame("C", 1, { pose: room, signal: { id: "1", kind: "say", text: "Ici !", remaining: 8000 } }), t);
    expect(await publishVisit(frame("D"), t)).toEqual([{ puuid: "C", pose: room }]);
    expect(await publishVisit(frame("D", 2, { pose: { ...room, x: 500 } }), t)).toEqual([{ puuid: "C", pose: room }]);
    expect(await publishVisit(frame("D", 3, { pose: room }), t)).toMatchObject([{ signal: { text: "Ici !" } }]);
    await publishVisit(frame("C", 2, { pose: room, signal: { id: "2", kind: "invite", to: "D", remaining: 9000 } }), t);
    expect(await publishVisit(frame("D", 4), t)).toMatchObject([{ signal: { kind: "invite", to: "D" } }]);
    expect(await publishVisit(frame("E"), t)).toEqual([{ puuid: "C", pose: room }, { puuid: "D", pose }]);
  });

  it("handles leaving, delayed packets and two tabs choosing the same profile", async () => {
    const t = 80_000;
    const other = { session: "second-tab-id" };
    await publishVisit(frame("A"), t);
    expect(await publishVisit(frame("A", 1, other), t)).toBe("occupied");
    await publishVisit(frame("A", 4, { pose: undefined }), t);
    expect(await publishVisit(frame("A", 3), t)).toBe("occupied");
    expect(await publishVisit(frame("B"), t)).toEqual([]);
    await publishVisit(frame("A", 1, other), t);
    expect(await publishVisit(frame("A", 5, { pose: undefined }), t)).toBe("occupied");
    expect(await publishVisit(frame("B", 2), t)).toEqual([{ puuid: "A", pose }]);
  });

  it("keeps the HTTP channel independent of scores, rejects unknown players and permits demo profiles only in an empty villa", async () => {
    expect((await post({ me: "A" })).status).toBe(400);
    expect((await post(frame("A"), { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post(frame("guest-jade"))).status).toBe(403);
    expect((await post(frame("unregistered"))).status).toBe(403);
    const real = await post(frame("F"));
    expect(real.status).toBe(200);
    expect(real.headers.get("cache-control")).toBe("no-store");
    expect((await post(frame("F", 1, { session: "another-session" }))).status).toBe(409);
    vi.mocked(kvGet).mockResolvedValueOnce(undefined);
    const guest = await post(frame("guest-jade"));
    expect(guest.status).toBe(200);
    expect(await guest.json()).toEqual([]);
  });
});

describe("summoner portrait", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("only loads numeric icons from the selected Data Dragon version", async () => {
    const fetch = vi.fn(async () => new Response(new Uint8Array([0])));
    vi.stubGlobal("fetch", fetch);
    const art = (query: string) => GET(new Request("http://localhost/api/art?" + query));
    for (const q of ["kind=profile&id=13", "kind=profile&id=test&v=1.1.1", "kind=profile&id=55&v=..", "kind=toString&id=3"]) {
      expect((await art(q)).status).toBe(400);
    }
    expect(fetch).not.toHaveBeenCalled();
    expect((await art("kind=profile&id=0&v=15.6.1")).headers.get("content-type")).toBe("image/png");
    expect(fetch).toHaveBeenCalledWith("https://ddragon.leagueoflegends.com/cdn/15.6.1/img/profileicon/0.png");
  });
});
