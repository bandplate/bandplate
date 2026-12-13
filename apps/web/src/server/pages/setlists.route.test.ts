// `/setlists`, `/setlists/[id]` and the metronome's `GET /api/setlists` over
// real HTTP, against the BUILT server — same harness and same reasons as
// `songs-events.route.test.ts` (never `astro dev`; one server per file, waited
// out on the way down).
//
// What this proves that the unit tests cannot: the no-JS forms really post to
// the page and land where they say, the guard keeps an anonymous visitor out,
// and a service token reaches the JSON through Astro's `/api` mount.
import { type ChildProcess, execFile, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { createServiceToken, generateToken, hashToken } from "@bandplate/core";
import { createDb, type Db, loginTokensRepo, membersRepo, songsRepo } from "@bandplate/db";
import { createClient } from "@libsql/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);

const PORT = 43225;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const REPO_ROOT = join(process.cwd(), "..", "..");

let dbDir: string;
let dbPath: string;
let child: ChildProcess | undefined;
let sessionCookie: string;
let bearer: string;
let alphaId: string;
let betaId: string;

async function waitForServer(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) {
        return;
      }
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server at ${url} did not become ready in time`);
}

async function withDb<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const client = createClient({ url: `file:${dbPath}` });
  try {
    return await fn(createDb(client));
  } finally {
    client.close();
  }
}

async function seed(): Promise<void> {
  await execFileAsync("pnpm", ["--filter", "@bandplate/db", "run", "migrate"], {
    cwd: REPO_ROOT,
    env: { ...process.env, BANDPLATE_DATABASE_URL: `file:${dbPath}` },
  });
  const token = generateToken();
  await withDb(async (db) => {
    const now = Date.now();
    const member = await membersRepo.create(db, {
      displayName: "Robin Route-Test",
      slug: "robin-route-test",
      email: "robin@example.com",
      status: "active",
      createdAt: now,
    });
    const alpha = await songsRepo.create(db, {
      title: "Alpha Song",
      slug: "alpha-song",
      tempoBpm: 128,
      timeSignature: "7/8",
      createdAt: now,
      updatedAt: now,
    });
    const beta = await songsRepo.create(db, {
      title: "Beta Song",
      slug: "beta-song",
      createdAt: now,
      updatedAt: now,
    });
    alphaId = alpha.id;
    betaId = beta.id;
    await loginTokensRepo.create(db, {
      memberId: member.id,
      tokenHash: await hashToken(token),
      expiresAt: now + 15 * 60 * 1000,
      requestedIp: null,
      createdAt: now,
    });
    const service = await createServiceToken(
      { db, mailer: { send: async () => {} }, clock: { now: () => now } } as never,
      { label: "metronome", scopes: ["songs:read", "setlists:read"] },
    );
    bearer = `Bearer ${service.rawToken}`;
  });

  const res = await fetch(`${ORIGIN}/login/${token}`, {
    method: "POST",
    headers: { origin: ORIGIN },
    redirect: "manual",
  });
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) {
    throw new Error("expected a Set-Cookie header from consuming the login token");
  }
  sessionCookie = setCookie.split(";")[0] ?? "";
}

function post(path: string, fields: Record<string, string>): Promise<Response> {
  return fetch(`${ORIGIN}${path}`, {
    method: "POST",
    headers: {
      cookie: sessionCookie,
      origin: ORIGIN,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(fields).toString(),
    redirect: "manual",
  });
}

describe("setlist routes over real HTTP", () => {
  beforeAll(async () => {
    dbDir = await mkdtemp(join(tmpdir(), "bandplate-setlists-route-"));
    dbPath = join(dbDir, "db.sqlite");
    await execFileAsync("pnpm", ["run", "build"], { cwd: process.cwd() });
    child = spawn(process.execPath, [join(process.cwd(), "dist", "start.mjs")], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PORT: String(PORT),
        HOST: "127.0.0.1",
        BANDPLATE_DATABASE_URL: `file:${dbPath}`,
        BANDPLATE_BOOTSTRAP_TOKEN: "route-test-bootstrap-token",
        BANDPLATE_APP_ORIGIN: ORIGIN,
        BANDPLATE_ALLOW_DEV_MAILER: "true",
        BANDPLATE_COOKIE_SECURE: "false",
        S3_ENDPOINT: "http://127.0.0.1:1",
        S3_PUBLIC_ENDPOINT: "http://127.0.0.1:1",
        S3_BUCKET: "unused-in-this-test",
        S3_REGION: "auto",
        S3_ACCESS_KEY_ID: "unused",
        S3_SECRET_ACCESS_KEY: "unused",
        NODE_ENV: "test",
      },
      stdio: "ignore",
    });
    await waitForServer(`${ORIGIN}/login`, 30_000);
    await seed();
  }, 120_000);

  afterAll(async () => {
    if (child && !child.killed) {
      const exited = new Promise<void>((resolve) => {
        child?.once("exit", () => resolve());
      });
      child.kill("SIGTERM");
      await Promise.race([exited, new Promise<void>((r) => setTimeout(r, 5_000))]);
    }
    await rm(dbDir, { recursive: true, force: true });
  });

  it("keeps an anonymous visitor out", async () => {
    const res = await fetch(`${ORIGIN}/setlists`, { redirect: "manual" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/login");
  });

  it("creates a setlist, fills it, reorders it, and the metronome reads it", async () => {
    const created = await post("/setlists", {
      intent: "create",
      name: "Club Show",
      date: "2026-12-20",
    });
    expect(created.status).toBe(302);
    const location = created.headers.get("location") ?? "";
    expect(location).toMatch(/^\/setlists\/[0-9a-f-]+$/);

    expect((await post(location, { intent: "items", op: "add", songId: alphaId })).status).toBe(
      302,
    );
    expect((await post(location, { intent: "items", op: "add", songId: betaId })).status).toBe(302);
    const moved = await post(location, { intent: "items", op: "up", index: "1", songId: betaId });
    expect(moved.headers.get("location")).toBe(`${location}#songs`);

    // A press made against the order before that move is refused in words.
    const stale = await post(location, { intent: "items", op: "up", index: "1", songId: betaId });
    expect(stale.status).toBe(200);
    expect(await stale.text()).toContain("The list changed in the meantime");

    const page = await fetch(`${ORIGIN}${location}`, { headers: { cookie: sessionCookie } });
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html.indexOf("Beta Song")).toBeLessThan(html.indexOf("Alpha Song"));
    expect(html).toContain("7/8");

    const list = await fetch(`${ORIGIN}/setlists`, { headers: { cookie: sessionCookie } });
    expect(await list.text()).toContain("Club Show");

    const api = await fetch(`${ORIGIN}/api/setlists`, { headers: { authorization: bearer } });
    expect(api.status).toBe(200);
    expect(await api.json()).toEqual({
      setlists: [
        {
          id: location.split("/").pop(),
          name: "Club Show",
          date: "2026-12-20",
          items: [
            { songId: betaId, title: "Beta Song", tempoBpm: null, timeSignature: null },
            { songId: alphaId, title: "Alpha Song", tempoBpm: 128, timeSignature: "7/8" },
          ],
        },
      ],
    });

    const songs = await fetch(`${ORIGIN}/api/songs`, { headers: { authorization: bearer } });
    expect((await songs.json()).songs).toHaveLength(2);
  });

  it("saves a time signature from the song form, normalised", async () => {
    const res = await post("/songs/beta-song", {
      intent: "update",
      songId: betaId,
      title: "Beta Song",
      timeSignature: "6 / 8",
    });
    expect(res.status).toBe(302);
    const saved = await withDb((db) => songsRepo.getById(db, betaId));
    expect(saved?.timeSignature).toBe("6/8");

    const bad = await post("/songs/beta-song", {
      intent: "update",
      songId: betaId,
      title: "Beta Song",
      timeSignature: "5/7",
    });
    expect(bad.status).toBe(200);
    expect(await bad.text()).toContain("like 4/4 or 7/8");
  });

  it("archives a setlist out of the list and out of the API", async () => {
    const created = await post("/setlists", { intent: "create", name: "Old Gig", date: "" });
    const location = created.headers.get("location") ?? "";
    const archived = await post(location, { intent: "archive" });
    expect(archived.headers.get("location")).toBe("/setlists?archived_ok=1");

    const api = await fetch(`${ORIGIN}/api/setlists`, { headers: { authorization: bearer } });
    const names = (await api.json()).setlists.map((s: { name: string }) => s.name);
    expect(names).toEqual(["Club Show"]);
  });
});
