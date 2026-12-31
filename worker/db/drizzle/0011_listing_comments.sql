CREATE TABLE `comment_feedback` (
	`comment_id` text NOT NULL,
	`reader` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	PRIMARY KEY(`comment_id`, `kind`, `reader`),
	FOREIGN KEY (`comment_id`) REFERENCES `comments`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reader`) REFERENCES `comment_readers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `comment_reports` ON `comment_feedback` (`kind`,`comment_id`);--> statement-breakpoint
CREATE TABLE `comments` (
	`id` text PRIMARY KEY NOT NULL,
	`app_id` text,
	`extension_id` text,
	`reader` text NOT NULL,
	`parent` text,
	`topic` text NOT NULL,
	`body` text NOT NULL,
	`hidden` integer DEFAULT false NOT NULL,
	`solution` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`edited_at` text,
	FOREIGN KEY (`app_id`) REFERENCES `apps`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`extension_id`) REFERENCES `extensions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reader`) REFERENCES `comment_readers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`parent`) REFERENCES `comments`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "one_listing" CHECK(("comments"."app_id" is null) <> ("comments"."extension_id" is null)),
	CONSTRAINT "valid_comment" CHECK(length("comments"."body") between 1 and 600)
);
--> statement-breakpoint
CREATE INDEX `app_discussion` ON `comments` (`app_id`,`parent`,`hidden`,`created_at`);--> statement-breakpoint
CREATE INDEX `extension_discussion` ON `comments` (`extension_id`,`parent`,`hidden`,`created_at`);--> statement-breakpoint
CREATE INDEX `thread_replies` ON `comments` (`parent`,`hidden`,`solution`);--> statement-breakpoint
CREATE INDEX `comment_author` ON `comments` (`reader`,`created_at`);--> statement-breakpoint
CREATE INDEX `recent_comments` ON `comments` (`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `one_solution` ON `comments` (`parent`) WHERE "comments"."solution" = 1;--> statement-breakpoint
CREATE TABLE `comment_sessions` (
	`digest` text PRIMARY KEY NOT NULL,
	`reader` text NOT NULL,
	`provider` text NOT NULL,
	`expires` integer NOT NULL,
	FOREIGN KEY (`reader`) REFERENCES `comment_readers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `comment_expiry` ON `comment_sessions` (`expires`);--> statement-breakpoint
CREATE INDEX `reader_sessions` ON `comment_sessions` (`reader`);--> statement-breakpoint
CREATE TABLE `comment_readers` (
	`id` text PRIMARY KEY NOT NULL,
	`identity` text NOT NULL,
	`banned` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `comment_readers_identity_unique` ON `comment_readers` (`identity`);