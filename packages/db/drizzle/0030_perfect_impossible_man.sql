CREATE TABLE `sites` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`bucket_id` text NOT NULL,
	`prefix` text DEFAULT '' NOT NULL,
	`hostname` text NOT NULL,
	`index_document` text DEFAULT 'index.html' NOT NULL,
	`error_document` text,
	`spa` integer DEFAULT false NOT NULL,
	`cache_mb` integer DEFAULT 64 NOT NULL,
	`cache_ttl_seconds` integer DEFAULT 300 NOT NULL,
	`cache_generation` integer DEFAULT 0 NOT NULL,
	`verify_token` text NOT NULL,
	`verified_at` integer,
	`certificate` text,
	`private_key` text,
	`certificate_expires_at` integer,
	`status` text DEFAULT 'unverified' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sites_hostname_unique` ON `sites` (`hostname`);