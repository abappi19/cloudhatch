CREATE TABLE `snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`volume_id` text NOT NULL,
	`name` text NOT NULL,
	`size_gib` integer NOT NULL,
	`status` text DEFAULT 'creating' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `snapshots_volume_name` ON `snapshots` (`volume_id`,`name`);