import type { Db } from "@bandplate/db";
import { setlistsRepo, songsRepo } from "@bandplate/db";
import { createTestDb } from "@bandplate/db/testing";
import { beforeEach, describe, expect, it } from "vitest";
import {
  applySetlistEdit,
  createSetlist,
  editSetlistItems,
  listSetlistsForIndex,
  parseSetlistDate,
  setSetlistArchived,
  updateSetlist,
} from "./setlists.js";

const NOW = 1_700_000_000_000;

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    fd.set(key, value);
  }
  return fd;
}

describe("applySetlistEdit", () => {
  const list = ["a", "b", "c"];

  it("adds to the end, repeats allowed", () => {
    expect(applySetlistEdit(list, { op: "add", songId: "a" })).toEqual(["a", "b", "c", "a"]);
  });

  it("moves a row up and down", () => {
    expect(applySetlistEdit(list, { op: "up", index: 1, songId: "b" })).toEqual(["b", "a", "c"]);
    expect(applySetlistEdit(list, { op: "down", index: 1, songId: "b" })).toEqual(["a", "c", "b"]);
  });

  it("removes a row", () => {
    expect(applySetlistEdit(list, { op: "remove", index: 2, songId: "c" })).toEqual(["a", "b"]);
  });

  it("refuses a move off either end", () => {
    expect(applySetlistEdit(list, { op: "up", index: 0, songId: "a" })).toBeUndefined();
    expect(applySetlistEdit(list, { op: "down", index: 2, songId: "c" })).toBeUndefined();
  });

  it("refuses a press made against a list that has changed since", () => {
    expect(applySetlistEdit(list, { op: "remove", index: 1, songId: "c" })).toBeUndefined();
    expect(applySetlistEdit(list, { op: "up", index: 5, songId: "a" })).toBeUndefined();
  });
});

describe("parseSetlistDate", () => {
  it("takes a real day and refuses anything else", () => {
    expect(parseSetlistDate("2026-12-20")).toBe("2026-12-20");
    expect(parseSetlistDate("2026-02-30")).toBeUndefined();
    expect(parseSetlistDate("20.12.2026")).toBeUndefined();
  });
});

describe("setlist forms", () => {
  let db: Db;

  beforeEach(async () => {
    db = await createTestDb();
  });

  it("creates with a name and an optional date, and refuses a blank name", async () => {
    const ok = await createSetlist(db, NOW, formData({ name: " Fest ", date: "2026-12-20" }));
    expect(ok).toMatchObject({ kind: "ok", setlist: { name: "Fest", date: "2026-12-20" } });

    const undated = await createSetlist(db, NOW, formData({ name: "Practice", date: "" }));
    expect(undated).toMatchObject({ kind: "ok", setlist: { date: null } });

    expect(await createSetlist(db, NOW, formData({ name: "  ", date: "" }))).toEqual({
      kind: "invalid",
      error: "nameRequired",
      field: "name",
    });
    expect(await createSetlist(db, NOW, formData({ name: "X", date: "nope" }))).toEqual({
      kind: "invalid",
      error: "dateInvalid",
      field: "date",
    });
  });

  it("updates, archives and unarchives", async () => {
    const set = await setlistsRepo.create(db, { name: "Fest", date: null, now: NOW });
    expect(
      await updateSetlist(db, NOW + 1, set.id, formData({ name: "Fest 2", date: "" })),
    ).toEqual({
      kind: "ok",
    });
    expect((await setlistsRepo.getById(db, set.id))?.name).toBe("Fest 2");

    await setSetlistArchived(db, NOW + 2, set.id, true);
    expect(await listSetlistsForIndex(db, false)).toEqual({ setlists: [], archivedCount: 1 });
    await setSetlistArchived(db, NOW + 3, set.id, false);
    expect((await listSetlistsForIndex(db, false)).setlists.map((s) => s.id)).toEqual([set.id]);

    expect(await updateSetlist(db, NOW, "missing", formData({ name: "x", date: "" }))).toEqual({
      kind: "not_found",
    });
  });

  it("edits the list one press at a time and refuses a stale press", async () => {
    const song = (title: string) =>
      songsRepo.create(db, { title, slug: title.toLowerCase(), createdAt: NOW, updatedAt: NOW });
    const a = await song("Alpha");
    const b = await song("Beta");
    const set = await setlistsRepo.create(db, { name: "Fest", date: null, now: NOW });

    await editSetlistItems(db, NOW, set.id, formData({ op: "add", songId: a.id }));
    await editSetlistItems(db, NOW, set.id, formData({ op: "add", songId: b.id }));
    expect(
      await editSetlistItems(db, NOW, set.id, formData({ op: "up", index: "1", songId: b.id })),
    ).toEqual({ kind: "ok" });
    expect((await setlistsRepo.listEntries(db, [set.id])).map((e) => e.songId)).toEqual([
      b.id,
      a.id,
    ]);

    // Made against the old order, where Beta was still second.
    expect(
      await editSetlistItems(db, NOW, set.id, formData({ op: "remove", index: "1", songId: b.id })),
    ).toEqual({ kind: "stale" });

    expect(
      await editSetlistItems(db, NOW, set.id, formData({ op: "add", songId: "nope" })),
    ).toEqual({ kind: "unknown_song" });

    const { setlists } = await listSetlistsForIndex(db, false);
    expect(setlists[0]?.songCount).toBe(2);
  });
});
