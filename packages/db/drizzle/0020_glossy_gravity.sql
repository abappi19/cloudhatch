CREATE TABLE `exposure` (
	`id` integer PRIMARY KEY NOT NULL,
	`domain` text,
	`email` text,
	`public` integer DEFAULT false NOT NULL,
	`account_key` text,
	`certificate` text,
	`private_key` text,
	`certificate_expires_at` integer
);
