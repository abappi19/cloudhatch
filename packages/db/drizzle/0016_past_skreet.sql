CREATE TABLE `bucket_grants` (
	`bucket_id` text NOT NULL,
	`access_key_id` text NOT NULL,
	`access` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`bucket_id`, `access_key_id`),
	FOREIGN KEY (`bucket_id`) REFERENCES `buckets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `buckets` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`public` integer DEFAULT false NOT NULL,
	`cors` text DEFAULT '[]' NOT NULL,
	`expire_days` integer,
	`status` text DEFAULT 'creating' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `buckets_name_unique` ON `buckets` (`name`);