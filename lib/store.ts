import { Redis } from "@upstash/redis";
import { promises as fs } from "fs";
import path from "path";

/**
 * Tiny key/value store: Upstash Redis on Vercel (env vars added by the
 * Vercel "Upstash for Redis" integration), local JSON file otherwise.
 */
const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = url && token ? new Redis({ url, token }) : undefined;

const FILE = path.join(process.cwd(), ".data", "store.json");

async function readFile(): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8"));
  } catch {
    return {};
  }
}

export const hasPersistentStore = !!redis;

export async function kvGet<T>(key: string): Promise<T | undefined> {
  if (redis) return ((await redis.get<T>(key)) ?? undefined) as T | undefined;
  return (await readFile())[key] as T | undefined;
}

export async function kvSet<T>(key: string, value: T): Promise<void> {
  if (redis) {
    await redis.set(key, value);
    return;
  }
  const all = await readFile();
  all[key] = value;
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(all));
}

/** Returns true if the lock was acquired. */
export async function kvLock(key: string, seconds: number): Promise<boolean> {
  if (!redis) return true;
  return (await redis.set(key, "1", { nx: true, ex: seconds })) === "OK";
}

export async function kvUnlock(key: string): Promise<void> {
  if (redis) await redis.del(key);
}
