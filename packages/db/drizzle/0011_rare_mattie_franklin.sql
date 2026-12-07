CREATE TABLE `load_balancers` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`subnet_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`engine` text NOT NULL,
	`address` text NOT NULL,
	`listeners` text NOT NULL,
	`certificates` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `load_balancers_project_name` ON `load_balancers` (`project_id`,`name`);--> statement-breakpoint
CREATE TABLE `target_groups` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`vpc_id` text NOT NULL,
	`name` text NOT NULL,
	`protocol` text NOT NULL,
	`port` integer NOT NULL,
	`health_check` text NOT NULL,
	`targets` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `target_groups_project_name` ON `target_groups` (`project_id`,`name`);