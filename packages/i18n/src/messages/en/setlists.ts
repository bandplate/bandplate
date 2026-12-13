// Words about setlists: `/setlists` and a setlist's own page. A setlist is the
// songs a gig plays, in order, and what the stage metronome loads.
import { plural } from "../../plural.js";

export const setlists = {
  title: "Setlists",
  addSetlist: "Add setlist",
  addEyebrow: "New setlist",
  addTitle: "Add a setlist",
  addSubtitle: "A name is enough. Songs go in on the next page.",

  nameLabel: "Name",
  nameHint: "The gig, or whatever you call this running order.",
  dateLabel: "Date",
  dateHint: "Optional. The newest one is on top.",
  cancel: "Cancel",
  save: "Save",

  /** The listing has nothing in it yet. */
  empty: "No setlists yet. Add the first one above.",
  emptyArchived: "Nothing archived.",
  /** The pill that shows archived setlists instead. */
  archived: "Archived",
  /** A setlist with no date, where the date would sit. */
  noDate: "No date",

  /** "12 songs" under a setlist's name. */
  songCount: (count: number): string =>
    `${count} ${plural("en", count, { one: "song", other: "songs" })}`,

  // --- one setlist ---------------------------------------------------------
  edit: "Edit",
  editEyebrow: "Edit setlist",
  saved: "Saved.",
  gone: "That setlist is gone.",
  /** The list changed between loading the page and pressing a button. */
  stale: "The list changed in the meantime. Here it is now; try again.",
  unknownSong: "That song is not in the library any more.",

  archivedBanner: "Archived. The metronome does not load it.",
  archiveThis: "Archive setlist",
  unarchiveThis: "Unarchive setlist",
  archiveHint: "For a gig that has been played. It drops out of the list and off the metronome.",

  addSongLabel: "Add a song",
  addSongCta: "Add",
  /** The add-a-song picker with no song chosen yet. */
  pickSong: "Choose a song",
  noSongsInLibrary: "The library has no songs yet. Add some on the Songs page first.",
  emptyList: "No songs in it yet. Add the first one below.",

  /** A song in the list that has since been archived in the library. */
  songArchived: "archived",

  moveUp: (title: string): string => `Move ${title} up`,
  moveDown: (title: string): string => `Move ${title} down`,
  remove: (title: string): string => `Remove ${title} from the setlist`,
};
