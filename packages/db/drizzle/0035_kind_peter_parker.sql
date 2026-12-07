CREATE TABLE `access_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`method` text NOT NULL,
	`path` text NOT NULL,
	`status` integer NOT NULL,
	`principal_id` text,
	`ip` text,
	`user_agent` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `access_log_created` ON `access_log` (`created_at`);--> statement-breakpoint
CREATE TABLE `access_log_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`retention_days` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `activity` ADD `ip` text;--> statement-breakpoint
ALTER TABLE `activity` ADD `user_agent` text;