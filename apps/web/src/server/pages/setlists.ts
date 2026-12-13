// `/setlists` and `/setlists/[id]` page logic. Same shape as
// `server/pages/events.ts`: form handlers that parse a `FormData`, validate
// with zod keys the page turns into sentences, and write through the repo.
//
// Setlists exist for the band's stage metronome, which reads them over
// `GET /api/setlists` (see `@bandplate/api`'s `routes/library.ts`). The page
// is deliberately small: a name, an optional date, songs in order.
//
// The list edits are no-JS forms, one per button (move up, move down, remove,
// add). Each names the row it acts on by position AND song, so a press made
// against a list somebody else changed in the meantime is refused instead of
// moving the wrong song. The decidable part of that is `applySetlistEdit`,
// below, which is pure and tested on its own.
import { type Db, setlistsRepo, songsRepo } from "@bandplate/db";
import { z } from "zod";

export type SetlistField = "name" | "date";

export type SetlistFormFailure = { kind: "invalid"; error: string; field: SetlistField };

function optionalText(value: FormDataEntryValue | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = String(value).trim();
  return trimmed === "" ? null : trimmed;
}

/** `YYYY-MM-DD` that is a real calendar day, or undefined. */
export function parseSetlistDate(value: string): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return undefined;
  }
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return undefined;
  }
  return value;
}

const setlistFieldsSchema = z.object({
  name: z.string().trim().min(1, "nameRequired").max(200),
  date: z
    .string()
    .nullable()
    .transform((v) => (v === null ? null : parseSetlistDate(v)))
    .refine((v): v is string | null => v !== undefined, "dateInvalid"),
});

function parseSetlistFields(formData: FormData) {
  return setlistFieldsSchema.safeParse({
    name: formData.get("name") ?? "",
    date: optionalText(formData.get("date")),
  });
}

function invalid(parsed: z.SafeParseError<unknown>): SetlistFormFailure {
  const issue = parsed.error.issues[0];
  return {
    kind: "invalid",
    error: issue?.message ?? "generic",
    field: (issue?.path[0] as SetlistField | undefined) ?? "name",
  };
}

export type CreateSetlistResult =
  | { kind: "ok"; setlist: setlistsRepo.Setlist }
  | SetlistFormFailure;

export async function createSetlist(
  db: Db,
  now: number,
  formData: FormData,
): Promise<CreateSetlistResult> {
  const parsed = parseSetlistFields(formData);
  if (!parsed.success) {
    return invalid(parsed);
  }
  const setlist = await setlistsRepo.create(db, { ...parsed.data, now });
  return { kind: "ok", setlist };
}

export type UpdateSetlistResult = { kind: "ok" } | { kind: "not_found" } | SetlistFormFailure;

export async function updateSetlist(
  db: Db,
  now: number,
  id: string,
  formData: FormData,
): Promise<UpdateSetlistResult> {
  const parsed = parseSetlistFields(formData);
  if (!parsed.success) {
    return invalid(parsed);
  }
  if (!(await setlistsRepo.getById(db, id))) {
    return { kind: "not_found" };
  }
  await setlistsRepo.update(db, id, { ...parsed.data, updatedAt: now });
  return { kind: "ok" };
}

/**
 * Archiving a setlist is not an admin action, unlike archiving a song: a
 * setlist is a working list for one gig, it hides only from the listing and
 * the metronome, and it comes back with one press.
 */
export async function setSetlistArchived(
  db: Db,
  now: number,
  id: string,
  archived: boolean,
): Promise<{ kind: "ok" } | { kind: "not_found" }> {
  if (!(await setlistsRepo.getById(db, id))) {
    return { kind: "not_found" };
  }
  await setlistsRepo.update(db, id, { archivedAt: archived ? now : null, updatedAt: now });
  return { kind: "ok" };
}

// ---------------------------------------------------------------------------
// Editing the list
// ---------------------------------------------------------------------------

export type SetlistEdit =
  | { op: "add"; songId: string }
  | { op: "up" | "down" | "remove"; index: number; songId: string };

/**
 * The new order after one edit, or `undefined` when the edit no longer fits
 * the list (the row at `index` is not `songId` any more, or the move would
 * leave the list). Pure: the page decides what to say about a refusal.
 */
export function applySetlistEdit(
  current: readonly string[],
  edit: SetlistEdit,
): string[] | undefined {
  if (edit.op === "add") {
    return [...current, edit.songId];
  }
  if (current[edit.index] !== edit.songId) {
    return undefined;
  }
  const next = [...current];
  if (edit.op === "remove") {
    next.splice(edit.index, 1);
    return next;
  }
  const target = edit.op === "up" ? edit.index - 1 : edit.index + 1;
  if (target < 0 || target >= next.length) {
    return undefined;
  }
  [next[edit.index], next[target]] = [next[target] as string, next[edit.index] as string];
  return next;
}

/** Reads an edit out of a row's form, or `undefined` if it is not one. */
export function parseSetlistEdit(formData: FormData): SetlistEdit | undefined {
  const op = formData.get("op");
  const songId = String(formData.get("songId") ?? "").trim();
  if (songId === "") {
    return undefined;
  }
  if (op === "add") {
    return { op, songId };
  }
  if (op !== "up" && op !== "down" && op !== "remove") {
    return undefined;
  }
  const index = Number(formData.get("index"));
  if (!Number.isInteger(index) || index < 0) {
    return undefined;
  }
  return { op, index, songId };
}

export type EditSetlistItemsResult =
  | { kind: "ok" }
  | { kind: "not_found" }
  /** The list changed under the press, or the form was not an edit. */
  | { kind: "stale" }
  | { kind: "unknown_song" };

export async function editSetlistItems(
  db: Db,
  now: number,
  id: string,
  formData: FormData,
): Promise<EditSetlistItemsResult> {
  const edit = parseSetlistEdit(formData);
  if (!edit) {
    return { kind: "stale" };
  }
  if (!(await setlistsRepo.getById(db, id))) {
    return { kind: "not_found" };
  }
  if (edit.op === "add" && !(await songsRepo.getById(db, edit.songId))) {
    return { kind: "unknown_song" };
  }
  const entries = await setlistsRepo.listEntries(db, [id]);
  const next = applySetlistEdit(
    entries.map((e) => e.songId),
    edit,
  );
  if (!next) {
    return { kind: "stale" };
  }
  await setlistsRepo.replaceSongs(db, id, next, now);
  return { kind: "ok" };
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export interface SetlistListItem extends setlistsRepo.Setlist {
  songCount: number;
}

export async function listSetlistsForIndex(
  db: Db,
  archived: boolean,
): Promise<{ setlists: SetlistListItem[]; archivedCount: number }> {
  const [setlists, archivedList] = await Promise.all([
    setlistsRepo.list(db, { archived }),
    archived ? Promise.resolve(undefined) : setlistsRepo.list(db, { archived: true }),
  ]);
  const entries = await setlistsRepo.listEntries(
    db,
    setlists.map((s) => s.id),
  );
  const counts = new Map<string, number>();
  for (const entry of entries) {
    counts.set(entry.setlistId, (counts.get(entry.setlistId) ?? 0) + 1);
  }
  return {
    setlists: setlists.map((s) => ({ ...s, songCount: counts.get(s.id) ?? 0 })),
    archivedCount: archived ? setlists.length : (archivedList?.length ?? 0),
  };
}

export async function getSetlistPageData(db: Db, id: string) {
  const setlist = await setlistsRepo.getById(db, id);
  if (!setlist) {
    return undefined;
  }
  const [entries, songs] = await Promise.all([
    setlistsRepo.listEntries(db, [id]),
    songsRepo.listForApi(db),
  ]);
  return { setlist, entries, songs };
}

/**
 * A setlist's `YYYY-MM-DD` as a timestamp the date formatters take: noon UTC,
 * which is the same calendar day in every time zone a band plays in.
 */
export function setlistDateMs(date: string | null): number | null {
  if (date === null) {
    return null;
  }
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d, 12);
}
