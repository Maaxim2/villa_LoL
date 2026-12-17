import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connectVoyage } from "../app/map/explore/connection";
import type { VoyagePose } from "../lib/voyage";

const start: VoyagePose = { x: 274, y: 8.3, z: 862, facing: 0, space: "land", region: "bilgewater", stance: "ground" };
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const respond = (status = 200) => Response.json([], { status });
const post = vi.fn(async (_url: string, _request: RequestInit) => respond());
const packet = (i: number) => JSON.parse(post.mock.calls.at(i)![1].body as string);

describe("voyage channel", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("fetch", post);
  });
  afterEach(() => {
    post.mockClear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("leaves once on hiding, resumes with a fresh session and cancels polling on exit", async () => {
    const status = vi.fn();
    const channel = connectVoyage("A", () => start, status);
    await tick();
    expect(status).toHaveBeenLastCalledWith("online", []);
    const { session } = packet(0);
    Object.assign(document, { hidden: true });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
    await tick(20_000);
    expect(post).toHaveBeenCalledTimes(2);
    expect(packet(1)).toEqual({ me: "A", session, seq: 2, leave: true });
    expect(post.mock.calls[1][1].keepalive).toBe(true);
    Object.assign(document, { hidden: false });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pageshow"));
    await tick();
    expect(packet(2)).toMatchObject({ seq: 1, pose: start });
    expect(packet(2).session).not.toBe(session);
    channel.close();
    window.dispatchEvent(new Event("pageshow"));
    await tick(20_000);
    expect(post).toHaveBeenCalledTimes(4);
    expect(packet(-1).leave).toBe(true);
  });

  it("recovers from an occupied profile and a failed request without taking over another session", async () => {
    const status = vi.fn();
    post.mockResolvedValueOnce(respond(409)).mockRejectedValueOnce(new Error("offline"));
    const channel = connectVoyage("A", () => start, status);
    await tick();
    expect(status).toHaveBeenLastCalledWith("occupied", []);
    await tick(4000);
    expect(status).toHaveBeenLastCalledWith("offline", []);
    await tick(900);
    expect(status).toHaveBeenLastCalledWith("online", []);
    expect(packet(2)).toMatchObject({ seq: 3, session: packet(0).session });
    channel.close();
  });

  it("does not repeat a local message in another room after fast travel", async () => {
    let pose = start;
    const channel = connectVoyage("A", () => pose, vi.fn());
    await tick();
    channel.send("say", "Sur le pont ?");
    await tick();
    expect(packet(-1).signal.text).toBe("Sur le pont ?");
    pose = { ...start, space: "door-70-81" };
    channel.wake();
    await tick();
    expect(packet(-1).pose).toEqual(pose);
    expect(packet(-1).signal).toBeUndefined();
    channel.close();
  });

  it("serialises urgent updates, expires the signal and never reports a late result after closing", async () => {
    let finish!: (r: Response) => void;
    const hold = () => new Promise<Response>(resolve => { finish = resolve; });
    post.mockImplementationOnce(hold);
    const status = vi.fn();
    const channel = connectVoyage("A", () => start, status);
    await tick();
    const gesture = channel.send("wave");
    channel.wake();
    await tick(100);
    expect(post).toHaveBeenCalledTimes(1);
    finish(respond());
    await tick(1);
    expect(packet(1).signal).toMatchObject({ id: gesture.id, kind: "wave", remaining: 4100 });
    await tick(4500);
    expect(packet(-1).signal).toBeUndefined();
    post.mockImplementationOnce(hold);
    channel.wake();
    await tick();
    channel.close();
    status.mockClear();
    finish(respond(403));
    await tick(10_000);
    expect(status).not.toHaveBeenCalled();
  });
});
