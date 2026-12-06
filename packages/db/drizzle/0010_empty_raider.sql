CREATE TABLE `volumes` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`size_gib` integer NOT NULL,
	`pool` text DEFAULT 'default' NOT NULL,
	`status` text DEFAULT 'creating' NOT NULL,
	`instance_id` text,
	`read_limit` text,
	`write_limit` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `volumes_project_name` ON `volumes` (`project_id`,`name`);