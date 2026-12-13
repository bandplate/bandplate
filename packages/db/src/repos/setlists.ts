import { uuidv7 } from "@bandplate/core";
import { asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "../client.js";
import { setlistItems, setlists, songs } from "../schema/sqlite/index.js";
import { chunk } from "./chunk.js";

export type Setlist = typeof setlists.$inferSelect;

/** One row of a setlist, with what a reader needs of its song. */
export interface SetlistEntry {
  setlistId: string;
  position: number;
  songId: string;
  title: string;
  slug: string;
  tempoBpm: number | null;
  timeSignature: string | null;
  /** The song is archived. It stays in the setlist; the page says so. */
  songArchived: boolean;
}

export interface CreateSetlistInput {
  name: string;
  /** `YYYY-MM-DD`, or null for a setlist with no date. */
  date: string | null;
  now: number;
}

export async function create(db: Db, input: CreateSetlistInput): Promise<Setlist> {
  const row: Setlist = {
    id: uuidv7(),
    name: input.name,
    date: input.date,
    archivedAt: null,
    createdAt: input.now,
    updatedAt: input.now,
  };
  await db.insert(setlists).values(row);
  return row;
}

export interface UpdateSetlistInput {
  name?: string;
  date?: string | null;
  /** `null` unarchives; a number archives at that timestamp. */
  archivedAt?: number | null;
  updatedAt: number;
}

/** Writes only the keys the caller supplied, like `songsRepo.update`. */
export async function update(db: Db, id: string, input: UpdateSetlistInput): Promise<void> {
  await db.update(setlists).set(input).where(eq(setlists.id, id));
}

/** A lookup, not a listing: an archived setlist still opens at its own URL. */
export async function getById(db: Db, id: string): Promise<Setlist | undefined> {
  const [row] = await db.select().from(setlists).where(eq(setlists.id, id)).limit(1);
  return row;
}

/**
 * The listing: newest date first, undated ones after every dated one (newest
 * created first among them). SQLite sorts NULL first in DESC, hence the
 * explicit `date IS NULL` key.
 */
export async function list(db: Db, options: { archived?: boolean } = {}): Promise<Setlist[]> {
  return db
    .select()
    .from(setlists)
    .where(options.archived ? sql`${setlists.archivedAt} IS NOT NULL` : isNull(setlists.archivedAt))
    .orderBy(sql`${setlists.date} IS NULL`, desc(setlists.date), desc(setlists.createdAt));
}

/**
 * Every entry of the given setlists, in position order within each. One
 * select per chunk of ids, kept under D1's 100-parameter cap. The join
 * selects named columns from both sides with no name shared between them, so
 * it is safe in a D1 batch too (see `read.ts`'s D1 trap).
 */
export async function listEntries(db: Db, setlistIds: readonly string[]): Promise<SetlistEntry[]> {
  const entries: SetlistEntry[] = [];
  for (const ids of chunk([...setlistIds], 90)) {
    const rows = await db
      .select({
        setlistId: setlistItems.setlistId,
        position: setlistItems.position,
        songId: setlistItems.songId,
        title: songs.title,
        slug: songs.slug,
        tempoBpm: songs.tempoBpm,
        timeSignature: songs.timeSignature,
        songArchivedAt: songs.archivedAt,
      })
      .from(setlistItems)
      .innerJoin(songs, eq(songs.id, setlistItems.songId))
      .where(inArray(setlistItems.setlistId, ids))
      .orderBy(asc(setlistItems.setlistId), asc(setlistItems.position));
    for (const { songArchivedAt, ...rest } of rows) {
      entries.push({ ...rest, songArchived: songArchivedAt !== null });
    }
  }
  return entries;
}

/**
 * Replaces a setlist's songs with `songIds`, in that order, in one batch.
 * Replace-all rather than move-one-row: the edit form always sends the whole
 * list, the list is a few dozen rows at most, and a single batch cannot leave
 * two rows on one position the way a sequence of moves could halfway through.
 */
export async function replaceSongs(
  db: Db,
  setlistId: string,
  songIds: readonly string[],
  now: number,
): Promise<void> {
  const statements = [
    db.delete(setlistItems).where(eq(setlistItems.setlistId, setlistId)),
    ...chunk(
      songIds.map((songId, position) => ({ setlistId, position, songId })),
      30,
    ).map((rows) => db.insert(setlistItems).values(rows)),
    db.update(setlists).set({ updatedAt: now }).where(eq(setlists.id, setlistId)),
  ];
  await db.batch(statements as unknown as Parameters<Db["batch"]>[0]);
}

/** Deletes a setlist and its rows. FKs are never enforced, so both by hand. */
export async function remove(db: Db, id: string): Promise<void> {
  await db.batch([
    db.delete(setlistItems).where(eq(setlistItems.setlistId, id)),
    db.delete(setlists).where(eq(setlists.id, id)),
  ]);
}

/**
 * Builds (does not execute) the delete of every setlist row naming a song,
 * for `songsRepo.remove`'s batch. Positions after it keep their gaps; every
 * reader orders by position and never assumes they are dense.
 */
export function buildRemoveSongStatement(db: Db, songId: string) {
  return db.delete(setlistItems).where(eq(setlistItems.songId, songId));
}
