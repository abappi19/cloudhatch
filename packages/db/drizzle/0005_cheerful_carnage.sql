CREATE TABLE `cluster` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text,
	`roles` text,
	`setup_token_hash` text,
	`setup_at` integer
);
