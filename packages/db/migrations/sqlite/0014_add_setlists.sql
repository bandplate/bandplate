-- Setlists (ordered songs per gig) and a time signature on songs, both for
-- the band's stage metronome, which reads them over GET /api/setlists and
-- GET /api/songs.
--
-- New tables and a plain nullable ADD COLUMN only. Nothing existing is
-- rebuilt or dropped (on D1 a DROP TABLE cascades; see
-- `src/migration-guard.ts`). No backfill: a NULL time signature is "nobody
-- wrote one down".
CREATE TABLE `setlist_items` (
	`setlist_id` text NOT NULL,
	`position` integer NOT NULL,
	`song_id` text NOT NULL,
	PRIMARY KEY(`setlist_id`, `position`)
);
--> statement-breakpoint
CREATE INDEX `setlist_items_song_id_idx` ON `setlist_items` (`song_id`);--> statement-breakpoint
CREATE TABLE `setlists` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`date` text,
	`archived_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `songs` ADD `time_signature` text;