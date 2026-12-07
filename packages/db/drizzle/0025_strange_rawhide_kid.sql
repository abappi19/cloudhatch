ALTER TABLE `instances` ADD `security_group_ids` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `instances` ADD `root_disk_gb` integer;