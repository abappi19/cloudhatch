ALTER TABLE `managed_services` ADD `node_id` text REFERENCES nodes(id);--> statement-breakpoint
ALTER TABLE `managed_services` ADD `keep_backups` integer DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE `managed_services` ADD `keep_days` integer;