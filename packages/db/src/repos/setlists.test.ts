import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../client.js";
import { setlistItems } from "../schema/sqlite/index.js";
import { createTestDb } from "../testing/create-test-db.js";
import * as setlistsRepo from "./setlists.js";
import * as songsRepo from "./songs.js";

const NOW = 1_700_000_000_000;

async function song(db: Db, title: string, extra: Partial<songsRepo.CreateSongInput> = {}) {
  return songsRepo.create(db, {
    title,
    slug: title.toLowerCase(),
    createdAt: NOW,
    updatedAt: NOW,
    ...extra,
  });
}

describe("setlistsRepo", () => {
  let db: Db;

  beforeEach(async () => {
    db = await createTestDb();
  });

  it("lists newest date first, undated last, archived apart", async () => {
    const older = await setlistsRepo.create(db, { name: "Old", date: "2026-01-10", now: NOW });
    const undated = await setlistsRepo.create(db, { name: "Someday", date: null, now: NOW + 1 });
    const newer = await setlistsRepo.create(db, { name: "New", date: "2026-12-20", now: NOW + 2 });
    const gone = await setlistsRepo.create(db, { name: "Gone", date: "2026-12-31", now: NOW });
    await setlistsRepo.update(db, gone.id, { archivedAt: NOW, updatedAt: NOW });

    expect((await setlistsRepo.list(db)).map((s) => s.id)).toEqual([
      newer.id,
      older.id,
      undated.id,
    ]);
    expect((await setlistsRepo.list(db, { archived: true })).map((s) => s.id)).toEqual([gone.id]);
  });

  it("keeps songs in the order they were saved, repeats included", async () => {
    const a = await song(db, "Alpha", { tempoBpm: 120, timeSignature: "6/8" });
    const b = await song(db, "Beta");
    const set = await setlistsRepo.create(db, { name: "Gig", date: null, now: NOW });

    await setlistsRepo.replaceSongs(db, set.id, [b.id, a.id, b.id], NOW + 5);
    const entries = await setlistsRepo.listEntries(db, [set.id]);
    expect(entries.map((e) => [e.position, e.title])).toEqual([
      [0, "Beta"],
      [1, "Alpha"],
      [2, "Beta"],
    ]);
    expect(entries[1]).toMatchObject({ tempoBpm: 120, timeSignature: "6/8", songArchived: false });
    expect((await setlistsRepo.getById(db, set.id))?.updatedAt).toBe(NOW + 5);

    await setlistsRepo.replaceSongs(db, set.id, [a.id], NOW + 6);
    expect((await setlistsRepo.listEntries(db, [set.id])).map((e) => e.songId)).toEqual([a.id]);
  });

  it("drops a deleted song's rows and keeps the rest in order", async () => {
    const a = await song(db, "Alpha");
    const b = await song(db, "Beta");
    const set = await setlistsRepo.create(db, { name: "Gig", date: null, now: NOW });
    await setlistsRepo.replaceSongs(db, set.id, [a.id, b.id, a.id], NOW);

    await songsRepo.remove(db, b.id);
    expect((await setlistsRepo.listEntries(db, [set.id])).map((e) => e.songId)).toEqual([
      a.id,
      a.id,
    ]);
  });

  it("removes a setlist with its rows", async () => {
    const a = await song(db, "Alpha");
    const set = await setlistsRepo.create(db, { name: "Gig", date: null, now: NOW });
    await setlistsRepo.replaceSongs(db, set.id, [a.id], NOW);
    await setlistsRepo.remove(db, set.id);
    expect(await setlistsRepo.getById(db, set.id)).toBeUndefined();
    expect(await db.select().from(setlistItems)).toHaveLength(0);
  });

  it("stays under D1's parameter cap for a full insert chunk", () => {
    const rows = Array.from({ length: 30 }, (_, position) => ({
      setlistId: "s",
      position,
      songId: "x",
    }));
    expect(db.insert(setlistItems).values(rows).toSQL().params.length).toBeLessThanOrEqual(100);
  });
});
