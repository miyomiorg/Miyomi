CREATE TABLE `catalog_context` (
	`slot` integer PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`request_id` text NOT NULL,
	`operation` text NOT NULL,
	`source` integer,
	`icon` text,
	`archive` text,
	CONSTRAINT "single_actor" CHECK("catalog_context"."slot"=1)
);
--> statement-breakpoint
CREATE TABLE `catalog_history` (
	`revision` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`actor` text NOT NULL,
	`request_id` text NOT NULL,
	`entity` text NOT NULL,
	`item` text NOT NULL,
	`label` text NOT NULL,
	`action` text NOT NULL,
	`previous` text,
	`following` text,
	`source` integer,
	`archive` text,
	`risk` integer NOT NULL,
	`recorded` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `history_item` ON `catalog_history` (`entity`,`item`,`revision`);--> statement-breakpoint
CREATE INDEX `history_actor` ON `catalog_history` (`actor`,`recorded`);--> statement-breakpoint
CREATE INDEX `history_time` ON `catalog_history` (`recorded`);--> statement-breakpoint
CREATE INDEX `history_save` ON `catalog_history` (`request_id`);