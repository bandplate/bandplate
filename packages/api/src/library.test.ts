// `GET /songs` and `GET /setlists` — see `routes/library.ts`. The response
// shape is a contract with the stage metronome's firmware, so these tests
// pin it exactly (`toEqual`, not `toMatchObject`): a new field is a decision,
// not an accident.
import { createServiceToken, type Scope } from "@bandplate/core";
import { setlistsRepo, songsRepo } from "@bandplate/db";
import { describe, expect, it } from "vitest";
import { buildTestApp, type TestApp } from "./test-helpers.js";

async function bearer(testApp: TestApp, scopes: Scope[]): Promise<Record<string, string>> {
  const created = await createServiceToken(
    { db: testApp.db, mailer: testApp.mailer, clock: testApp.clock },
    { label: "metronome", scopes },
  );
  return { authorization: `Bearer ${created.rawToken}` };
}

async function seed(testApp: TestApp) {
  const now = testApp.clock.now();
  const song = (title: string, extra: Partial<songsRepo.CreateSongInput> = {}) =>
    songsRepo.create(testApp.db, {
      title,
      slug: title.toLowerCase().replace(/\s+/g, "-"),
      lyrics: "la la la",
      chordProgression: "Am F C G",
      notes: "keep it tight",
      createdAt: now,
      updatedAt: now,
      ...extra,
    });
  const nightbus = await song("Nightbus", { tempoBpm: 128, timeSignature: "4/4" });
  const waltz = await song("Another Waltz", { tempoBpm: 96, timeSignature: "3/4" });
  const untimed = await song("Untimed");
  const archived = await song("Old One", { tempoBpm: 100 });
  await songsRepo.update(testApp.db, archived.id, { archivedAt: now, updatedAt: now });
  return { nightbus, waltz, untimed, archived };
}

describe("GET /songs", () => {
  it("lists non-archived songs by title with only the click-track fields", async () => {
    const testApp = await buildTestApp();
    const { nightbus, waltz, untimed } = await seed(testApp);

    const res = await testApp.app.request("/songs", {
      headers: await bearer(testApp, ["songs:read"]),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      songs: [
        { id: waltz.id, title: "Another Waltz", tempoBpm: 96, timeSignature: "3/4" },
        { id: nightbus.id, title: "Nightbus", tempoBpm: 128, timeSignature: "4/4" },
        { id: untimed.id, title: "Untimed", tempoBpm: null, timeSignature: null },
      ],
    });
  });

  it("refuses a token without songs:read, and an anonymous caller", async () => {
    const testApp = await buildTestApp();
    const wrong = await testApp.app.request("/songs", {
      headers: await bearer(testApp, ["setlists:read"]),
    });
    expect(wrong.status).toBe(403);
    expect((await testApp.app.request("/songs")).status).toBe(403);
  });
});

describe("GET /setlists", () => {
  it("lists non-archived setlists newest first with their songs in running order", async () => {
    const testApp = await buildTestApp();
    const { nightbus, waltz, untimed } = await seed(testApp);
    const now = testApp.clock.now();
    const older = await setlistsRepo.create(testApp.db, { name: "Club", date: "2026-11-01", now });
    const newer = await setlistsRepo.create(testApp.db, { name: "Fest", date: "2026-12-20", now });
    const undated = await setlistsRepo.create(testApp.db, { name: "Practice", date: null, now });
    const gone = await setlistsRepo.create(testApp.db, { name: "Gone", date: "2027-01-01", now });
    await setlistsRepo.update(testApp.db, gone.id, { archivedAt: now, updatedAt: now });
    await setlistsRepo.replaceSongs(testApp.db, newer.id, [waltz.id, nightbus.id, waltz.id], now);
    await setlistsRepo.replaceSongs(testApp.db, older.id, [untimed.id], now);

    const res = await testApp.app.request("/setlists", {
      headers: await bearer(testApp, ["setlists:read"]),
    });
    expect(res.status).toBe(200);
    const waltzItem = {
      songId: waltz.id,
      title: "Another Waltz",
      tempoBpm: 96,
      timeSignature: "3/4",
    };
    expect(await res.json()).toEqual({
      setlists: [
        {
          id: newer.id,
          name: "Fest",
          date: "2026-12-20",
          items: [
            waltzItem,
            { songId: nightbus.id, title: "Nightbus", tempoBpm: 128, timeSignature: "4/4" },
            waltzItem,
          ],
        },
        {
          id: older.id,
          name: "Club",
          date: "2026-11-01",
          items: [{ songId: untimed.id, title: "Untimed", tempoBpm: null, timeSignature: null }],
        },
        { id: undated.id, name: "Practice", date: null, items: [] },
      ],
    });
  });

  it("refuses a token holding only songs:read", async () => {
    const testApp = await buildTestApp();
    const res = await testApp.app.request("/setlists", {
      headers: await bearer(testApp, ["songs:read"]),
    });
    expect(res.status).toBe(403);
  });
});
