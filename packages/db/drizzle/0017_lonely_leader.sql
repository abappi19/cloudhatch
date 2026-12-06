ALTER TABLE `instances` ADD `client_token` text;--> statement-breakpoint
CREATE UNIQUE INDEX `instances_client_token` ON `instances` (`project_id`,`client_token`);