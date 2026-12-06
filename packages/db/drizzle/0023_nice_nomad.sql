CREATE TABLE `overlay_peers` (
	`node_id` text PRIMARY KEY NOT NULL,
	`public_key` text NOT NULL,
	`endpoint` text,
	`public` integer NOT NULL,
	`address` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`node_id`) REFERENCES `nodes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `overlay_peers_address_unique` ON `overlay_peers` (`address`);