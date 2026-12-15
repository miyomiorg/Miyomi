CREATE TABLE `extension_updates` (
	`source` text PRIMARY KEY NOT NULL,
	`attempted_at` integer NOT NULL,
	`checked_at` integer,
	`published_at` text,
	`reference` text
);
