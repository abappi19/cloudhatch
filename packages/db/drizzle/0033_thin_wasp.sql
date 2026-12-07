CREATE TABLE `stack_resources` (
	`id` text PRIMARY KEY NOT NULL,
	`stack_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`physical_id` text NOT NULL,
	`inputs` text NOT NULL,
	`attributes` text DEFAULT '{}' NOT NULL,
	`depends_on` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`stack_id`) REFERENCES `stacks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stack_resources_stack_name` ON `stack_resources` (`stack_id`,`name`);--> statement-breakpoint
CREATE TABLE `stacks` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`template` text NOT NULL,
	`parameters` text DEFAULT '{}' NOT NULL,
	`outputs` text DEFAULT '{}' NOT NULL,
	`status` text NOT NULL,
	`status_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stacks_project_name` ON `stacks` (`project_id`,`name`);