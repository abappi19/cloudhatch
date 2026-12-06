CREATE TABLE `instances` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`instance_type` text NOT NULL,
	`image_id` text NOT NULL,
	`key_pair_id` text,
	`user_data` text,
	`subnet_id` text,
	`node_id` text,
	`state` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`node_id`) REFERENCES `nodes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `instances_project` ON `instances` (`project_id`);--> statement-breakpoint
CREATE INDEX `instances_node` ON `instances` (`node_id`);