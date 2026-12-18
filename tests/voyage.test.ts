import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/voyage/route";
import { GET } from "../app/api/art/route";
import { kvGet } from "../lib/store";
import { parseVisit, VISIT_TTL, type Visit, type VoyagePose } from "../lib/voyage";
import { limits } from "../lib/geography";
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
    for (const change of [{ x: null }, { y: Infinity }, { z: limits.north-1 }, { facing: "2" }, { region: "villa" },
      { space: "sea" }, { space: "__proto__" }, { stance: "swim" }, { stance: ["air"] }]) {
      expect(parseVisit({ ...visit, pose: { ...pose, ...change } })).toBeUndefined();
    }
    for (const bad of [{ text: " " }, { text: "b".repeat(73) }, { kind: "toString" }, { remaining: 999999 }, { kind: "invite", to: "A" }]) {
      expect(parseVisit({ ...visit, signal: { ...message, ...bad } })).toBeUndefined();
    }
    expect(parseVisit({ ...visit, leave: true, signal: message })?.pose).toBeUndefined();
  });

  it("accepts signed door locations only inside the chart",()=>{
    const packet=(space:string)=>frame("A",1,{pose:{...pose,space}});
    for(const space of ["door--7200-17440","door-22560--7200","door--2200--413"]) {
      expect(parseVisit(packet(space))).toEqual(packet(space));
    }
    for(const space of ["door--7201-20","door-22561-0","door-120-17441","door-22--7201","door---20-25"]) {
      expect(parseVisit(packet(space))).toBeUndefined();
    }
  });

  it("uses the same outer coastline for the swimmer and the shared mooring",()=>{
    for(const x of [limits.west, limits.east]) for(const z of [limits.north, limits.south]) {
      const location={...pose,space:"sea",stance:"swim",x,z,y:-24,ship:{x,z,heading:1}};
      const packet={...frame("A"),pose:location};
      expect(parseVisit(packet)?.pose).toEqual(location);
      for(const delta of [{x:x+Math.sign(x)},{z:z+Math.sign(z)}]) {
        expect(parseVisit({...packet,pose:{...location,...delta}})).toBeUndefined();
        expect(parseVisit({...packet,pose:{...location,ship:{...location.ship,...delta}}})).toBeUndefined();
      }
    }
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

  it("only lets the intended neighbour answer a current high five on the same level", async () => {
    const t=110_000;
    const offer={id:"gesture-1",kind:"highFive" as const,to:"B",remaining:8000};
    const reply={...offer,kind:"clap" as const,to:"A",remaining:3500};
    expect(parseVisit(frame("A",1,{signal:offer}))?.signal).toEqual(offer);
    for(const to of ["A","",undefined]) {
      expect(parseVisit(frame("A",1,{signal:{...offer,to}}))).toBeUndefined();
    }
    await publishVisit(frame("A",1,{signal:offer}),t);
    expect(await publishVisit(frame("C"),t+1)).toEqual([{puuid:"A",pose}]);
    let seq=0;
    for(const change of [{x:pose.x+26},{y:pose.y+6},{stance:"flight" as const},{space:"zaun"}]) {
      expect(await publishVisit(frame("B",++seq,{pose:{...pose,...change}}),t+seq)).toContainEqual({puuid:"A",pose});
    }
    expect(await publishVisit(frame("B",++seq),t+10)).toContainEqual({puuid:"A",pose,signal:{...offer,remaining:7990}});
    await publishVisit(frame("B",++seq,{signal:reply}),t+12);
    expect(await publishVisit(frame("A",2,{signal:offer}),t+16)).toContainEqual({puuid:"B",pose,signal:{...reply,remaining:3496}});
    expect(await publishVisit(frame("A",3,{signal:{...offer,id:"gesture-2"}}),t+18)).toContainEqual({puuid:"B",pose});
    expect(await publishVisit(frame("A",4,{signal:offer}),t+4000)).toContainEqual({puuid:"B",pose});
  });

  it("uses the moving deck for gestures when passenger updates arrive one wave apart", async()=>{
    const t=128_000;
    const a={...pose,x:455,y:18,z:789,deck:{x:-16.9,z:-2.35,facing:0}};
    const b={...pose,x:491,y:20,z:814,deck:{x:-16.9,z:2.35,facing:0}};
    const signal={id:"gesture-3",kind:"highFive" as const,to:"B",remaining:8000};
    await publishVisit(frame("A",1,{pose:a,signal}),t);
    expect(await publishVisit(frame("B",1,{pose:b}),t+620))
      .toContainEqual({puuid:"A",pose:a,signal:{...signal,remaining:7380}});
    let sequence=1;
    for(const deck of [undefined,{...b.deck,x:4},{...b.deck,lift:2}]) {
      expect(await publishVisit(frame("B",++sequence,{pose:{...a,deck}}),t+680))
        .toContainEqual({puuid:"A",pose:a});
    }
  });

  it("sanitises the helmsman and local passenger coordinates separately from a mooring", () => {
    const ship={x:445,z:777,heading:.6,knots:13};
    const deck={x:-15,z:0,facing:0};
    const helm={...pose,x:425,y:19,z:805,ship,deck};
    const visit=frame("A",1,{pose:helm});
    expect(parseVisit(visit)).toEqual(visit);
    const moored=frame("B",1,{pose:{...pose,ship:{x:445,z:777,heading:.6}}});
    expect(parseVisit(moored)).toEqual(moored);
    const passenger=frame("C",1,{pose:{...helm,ship:undefined}});
    expect(parseVisit(passenger)).toEqual(passenger);
    for(const change of [{deck:undefined},{x:0},{y:400},{space:"zaun"},{stance:"air"},
      {deck:{...deck,z:20}},{deck:{...deck,lift:30}},{deck:{...deck,x:2}},{deck:{...deck,x:20,z:4}},
      {ship:null},{ship:{...ship,heading:NaN}},{ship:{...ship,knots:-10}},
      {ship:{...ship,knots:32}},{ship:{...ship,heading:9}}]) {
      expect(parseVisit({...visit,pose:{...helm,...change}})).toBeUndefined();
    }
    const pilot={puuid:"A",pose:helm};
    expect(sameCompanions([pilot],[{...pilot,pose:{...helm,ship:{...ship,knots:0}}}])).toBe(false);
    expect(sameCompanions([pilot],[{...pilot,pose:{...helm,deck:{...deck,z:.1}}}])).toBe(false);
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
