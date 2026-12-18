import { neon } from "@neondatabase/serverless";
import { Redis } from "@upstash/redis";
import { promises as fs } from "fs";
import { createHash, randomUUID } from "crypto";
import path from "path";

/**
 * Tiny key/value store. In order of preference:
 * 1. Neon Postgres (DATABASE_URL / POSTGRES_URL, added by the Vercel "Neon" integration, free plan)
 * 2. Upstash Redis (KV_REST_API_URL / KV_REST_API_TOKEN)
 * 3. Local JSON file (dev only, not durable on Vercel)
 */
const pgUrl = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
const sql = pgUrl ? neon(pgUrl) : undefined;

const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = !sql && url && token ? new Redis({ url, token }) : undefined;

// Vercel's code folder is read-only: without a database, fall back to /tmp (lost between instances).
const FILE = process.env.VERCEL ? path.join("/tmp", "villa-store.json") : path.join(process.cwd(), ".data", "store.json");

let tableReady: Promise<unknown> | undefined;
function ensureTable() {
  if (!sql) return Promise.resolve();
  tableReady ??= sql`CREATE TABLE IF NOT EXISTS villa_kv (
      key text PRIMARY KEY,
      value jsonb NOT NULL,
      expires_at timestamptz
    )`.catch((e) => {
    tableReady = undefined;
    throw e;
  });
  return tableReady;
}

async function readFile(): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw e;
  }
}

export const hasPersistentStore = !!sql || !!redis;

/** The live map uses the same configured backend, with short-lived rows
 * independent of the scoreboard and its synchronisation lock. */
export async function presenceStore() {
  await ensureTable();
  return { sql, redis };
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  if (sql) {
    await ensureTable();
    const rows = await sql`SELECT value FROM villa_kv WHERE key = ${key}`;
    return (rows[0]?.value ?? undefined) as T | undefined;
  }
  if (redis) return ((await redis.get<T>(key)) ?? undefined) as T | undefined;
  return (await readFile())[key] as T | undefined;
}

export async function kvSet<T>(key: string, value: T): Promise<void> {
  await kvCommit({ [key]: value });
}

/** Publish a weekend and its archive index (or remove an archive) in one commit. */
export async function kvCommit(values: Record<string, unknown>, remove: string[] = []): Promise<void> {
  const entries = Object.entries(values);
  if (sql) {
    await ensureTable();
    const queries = entries.map(([key, value]) => sql`
      INSERT INTO villa_kv (key, value) VALUES (${key}, ${JSON.stringify(value)}::jsonb)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expires_at = NULL`);
    if (remove.length) queries.push(sql`DELETE FROM villa_kv WHERE key = ANY(${remove}::text[])`);
    if (queries.length === 1) await queries[0];
    else await sql.transaction(queries);
    return;
  }
  if (redis) {
    if (entries.length === 1 && !remove.length) await redis.set(...entries[0]);
    else {
      const tx = redis.multi();
      for (const [key, value] of entries) tx.set(key, value);
      if (remove.length) tx.del(...remove);
      await tx.exec();
    }
    return;
  }
  // Live snapshots, build caches and actions share a single file across Next workers.
  // Publish a complete snapshot atomically and never acknowledge a failed write.
  const tmp = FILE + "." + randomUUID();
  for (let attempt = 0; !(await kvLock("file", 30)); attempt++) {
    if (attempt >= 100) throw new Error("Stockage local occupé");
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  try {
    const all = await readFile();
    Object.assign(all, values);
    for (const key of remove) delete all[key];
    await fs.writeFile(tmp, JSON.stringify(all));
    await fs.rename(tmp, FILE);
  } finally {
    await kvUnlock("file");
  }
}

const lockFile = (key: string) => FILE + "." + createHash("sha256").update(key).digest("hex") + ".lock";

/** Returns true if the lock was acquired. */
export async function kvLock(key: string, seconds: number): Promise<boolean> {
  if (sql) {
    await ensureTable();
    const rows = await sql`INSERT INTO villa_kv (key, value, expires_at)
      VALUES (${key}, '1'::jsonb, now() + make_interval(secs => ${seconds}))
      ON CONFLICT (key) DO UPDATE SET expires_at = EXCLUDED.expires_at
        WHERE villa_kv.expires_at IS NULL OR villa_kv.expires_at < now()
      RETURNING key`;
    return rows.length > 0;
  }
  if (redis) return (await redis.set(key, "1", { nx: true, ex: seconds })) === "OK";
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const file = lockFile(key);
  try {
    await fs.writeFile(file, "", { flag: "wx" });
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    // Recover a lock left behind by a stopped dev server.
    const stat = await fs.stat(file).catch(() => undefined);
    if (stat && Date.now() - stat.mtimeMs > seconds * 1000) await fs.unlink(file).catch(() => undefined);
    return false;
  }
}

export async function kvUnlock(key: string): Promise<void> {
  if (sql) {
    await sql`DELETE FROM villa_kv WHERE key = ${key}`;
    return;
  }
  if (redis) await redis.del(key);
  else await fs.unlink(lockFile(key));
}
