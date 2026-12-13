// `GET /songs` and `GET /setlists` — the read-only JSON a headless reader
// pulls the band's songs and running orders from. The first one is the stage
// metronome (Roostonome), which syncs over WiFi with a service token
// (`Authorization: Bearer bpk_...`) holding `songs:read` and `setlists:read`.
//
// `requireScopes`, not `requireServiceScopes`: a signed-in member already
// holds both scopes, and there is nothing here a member should not see.
//
// The shape is a CONTRACT with firmware parsing it in a few kilobytes of RAM,
// so it carries only what a click track needs. No lyrics, chords or notes,
// and no field gets renamed without the device changing with it:
//
//   GET /songs    -> { songs: [{ id, title, tempoBpm, timeSignature }] }
//   GET /setlists -> { setlists: [{ id, name, date, items: [
//                      { songId, title, tempoBpm, timeSignature } ] }] }
//
// `tempoBpm` and `timeSignature` ("N/D", e.g. "6/8") are null when nobody
// wrote one down; the reader picks its own default. Songs: non-archived,
// by title. Setlists: non-archived, newest `date` (YYYY-MM-DD) first,
// undated last, items in running order.
import { type Db, setlistsRepo, songsRepo } from "@bandplate/db";
import { type GuardedRouter, requireScopes } from "../route-registry.js";

export interface LibraryRouteDeps {
  db: Db;
}

export function registerLibraryRoutes(router: GuardedRouter, deps: LibraryRouteDeps): void {
  router.get("/songs", requireScopes("songs:read"), async (c) => {
    const songs = await songsRepo.listForApi(deps.db);
    return c.json({ songs }, 200);
  });

  router.get("/setlists", requireScopes("setlists:read"), async (c) => {
    const setlists = await setlistsRepo.list(deps.db);
    const entries = await setlistsRepo.listEntries(
      deps.db,
      setlists.map((s) => s.id),
    );
    const bySetlist = new Map<string, setlistsRepo.SetlistEntry[]>();
    for (const entry of entries) {
      const list = bySetlist.get(entry.setlistId) ?? [];
      list.push(entry);
      bySetlist.set(entry.setlistId, list);
    }
    return c.json(
      {
        setlists: setlists.map((s) => ({
          id: s.id,
          name: s.name,
          date: s.date,
          items: (bySetlist.get(s.id) ?? []).map((e) => ({
            songId: e.songId,
            title: e.title,
            tempoBpm: e.tempoBpm,
            timeSignature: e.timeSignature,
          })),
        })),
      },
      200,
    );
  });
}
