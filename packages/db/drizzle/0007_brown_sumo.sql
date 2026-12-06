CREATE TABLE `alarms` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`resource_id` text NOT NULL,
	`metric` text NOT NULL,
	`comparison` text NOT NULL,
	`threshold` real NOT NULL,
	`period_seconds` integer DEFAULT 60 NOT NULL,
	`evaluation_periods` integer DEFAULT 1 NOT NULL,
	`webhook_url` text,
	`state` text DEFAULT 'INSUFFICIENT_DATA' NOT NULL,
	`state_reason` text,
	`state_changed_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `alarms_project_name` ON `alarms` (`project_id`,`name`);