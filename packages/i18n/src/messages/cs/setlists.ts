// Slova o setlistech: `/setlists` a stránka jednoho setlistu.
//
// ┌─ PROOFREADING ─────────────────────────────────────────────────────────┐
// │ English on each line as a trailing comment. Edit here; the edit is the  │
// │ fix. Register is INFORMAL (tykání).                                     │
// │                                                                        │
// │ GLOSSARY IN USE HERE:                                                   │
// │   setlist → setlist (kapely to tak říkají) · song → skladba             │
// └────────────────────────────────────────────────────────────────────────┘
import { plural } from "../../plural.js";
import type { setlists as enSetlists } from "../en/setlists.js";

export const setlists = {
  title: "Setlisty", // en: Setlists
  addSetlist: "Přidat setlist", // en: Add setlist
  addEyebrow: "Nový setlist", // en: New setlist
  addTitle: "Přidat setlist", // en: Add a setlist
  // en: A name is enough. Songs go in on the next page.
  addSubtitle: "Stačí název. Skladby přidáš na další stránce.",

  nameLabel: "Název", // en: Name
  // en: The gig, or whatever you call this running order.
  nameHint: "Koncert, nebo jak tomuhle pořadí říkáte.",
  dateLabel: "Datum", // en: Date
  dateHint: "Nepovinné. Nejnovější je nahoře.", // en: Optional. The newest one is on top.
  cancel: "Zrušit", // en: Cancel
  save: "Uložit", // en: Save

  // en: No setlists yet. Add the first one above.
  empty: "Zatím žádné setlisty. Přidej první nahoře.",
  emptyArchived: "Nic archivovaného.", // en: Nothing archived.
  archived: "Archiv", // en: Archived
  noDate: "Bez data", // en: No date

  // en: "12 songs"
  songCount: (count: number): string =>
    `${count} ${plural("cs", count, { one: "skladba", few: "skladby", many: "skladby", other: "skladeb" })}`,

  edit: "Upravit", // en: Edit
  editEyebrow: "Upravit setlist", // en: Edit setlist
  saved: "Uloženo.", // en: Saved.
  gone: "Tenhle setlist už neexistuje.", // en: That setlist is gone.
  // en: The list changed in the meantime. Here it is now; try again.
  stale: "Mezitím se seznam změnil. Tady je, jak vypadá teď. Zkus to znovu.",
  // en: That song is not in the library any more.
  unknownSong: "Tahle skladba už v knihovně není.",

  // en: Archived. The metronome does not load it.
  archivedBanner: "Archivováno. Metronom ho nenačte.",
  archiveThis: "Archivovat setlist", // en: Archive setlist
  unarchiveThis: "Vrátit z archivu", // en: Unarchive setlist
  // en: For a gig that has been played. It drops out of the list and off the metronome.
  archiveHint: "Na odehraný koncert. Zmizí ze seznamu i z metronomu.",

  addSongLabel: "Přidat skladbu", // en: Add a song
  addSongCta: "Přidat", // en: Add
  pickSong: "Vyber skladbu", // en: Choose a song
  // en: The library has no songs yet. Add some on the Songs page first.
  noSongsInLibrary: "V knihovně zatím nejsou skladby. Nejdřív nějaké přidej na stránce Skladby.",
  // en: No songs in it yet. Add the first one below.
  emptyList: "Zatím v něm nic není. Přidej první skladbu dole.",

  songArchived: "archivovaná", // en: archived

  moveUp: (title: string): string => `Posunout ${title} výš`, // en: Move ${title} up
  moveDown: (title: string): string => `Posunout ${title} níž`, // en: Move ${title} down
  // en: Remove ${title} from the setlist
  remove: (title: string): string => `Odebrat ${title} ze setlistu`,
} satisfies typeof enSetlists;
