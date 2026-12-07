CREATE TABLE `analytics_sites` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`service_id` text NOT NULL,
	`name` text NOT NULL,
	`domain` text NOT NULL,
	`website_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`service_id`) REFERENCES `managed_services`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `managed_backups` (
	`id` text PRIMARY KEY NOT NULL,
	`service_id` text NOT NULL,
	`key` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`trigger` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`service_id`) REFERENCES `managed_services`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `managed_backups_key_unique` ON `managed_backups` (`key`);--> statement-breakpoint
CREATE INDEX `managed_backups_service` ON `managed_backups` (`service_id`);--> statement-breakpoint
CREATE TABLE `managed_services` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`engine` text NOT NULL,
	`version` text NOT NULL,
	`size` text NOT NULL,
	`storage_gb` integer NOT NULL,
	`subnet_id` text NOT NULL,
	`status` text DEFAULT 'creating' NOT NULL,
	`endpoint` text,
	`username` text NOT NULL,
	`password` text NOT NULL,
	`linked_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `managed_services_project_name` ON `managed_services` (`project_id`,`name`) WHERE status != 'deleted';