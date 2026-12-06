CREATE TABLE `autoscaling_groups` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`launch_template` text NOT NULL,
	`min_size` integer NOT NULL,
	`max_size` integer NOT NULL,
	`desired_capacity` integer NOT NULL,
	`target_metric` text DEFAULT 'cpu' NOT NULL,
	`target_value` real NOT NULL,
	`scale_out_cooldown_seconds` integer DEFAULT 60 NOT NULL,
	`scale_in_cooldown_seconds` integer DEFAULT 300 NOT NULL,
	`health_check_grace_seconds` integer DEFAULT 300 NOT NULL,
	`target_group_id` text,
	`status` text DEFAULT 'active' NOT NULL,
	`last_scaled_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `autoscaling_groups_project_name` ON `autoscaling_groups` (`project_id`,`name`);--> statement-breakpoint
CREATE TABLE `autoscaling_instances` (
	`id` text PRIMARY KEY NOT NULL,
	`group_id` text NOT NULL,
	`instance_id` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `autoscaling_groups`(`id`) ON UPDATE no action ON DELETE cascade
);
