CREATE TABLE `project_quotas` (
	`project_id` text NOT NULL,
	`resource` text NOT NULL,
	`limit` integer,
	`used` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`project_id`, `resource`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
