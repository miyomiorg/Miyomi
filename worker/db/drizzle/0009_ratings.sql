CREATE TABLE `ratings` (
	`item_type` text NOT NULL,
	`item_id` text NOT NULL,
	`voter_id` text NOT NULL,
	`score` integer NOT NULL,
	PRIMARY KEY(`item_type`, `item_id`, `voter_id`),
	CONSTRAINT "ratings_score" CHECK("ratings"."score" IN (1, 2, 3, 4, 5)),
	CONSTRAINT "ratings_type" CHECK("ratings"."item_type" IN ('app', 'extension'))
);
