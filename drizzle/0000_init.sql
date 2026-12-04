CREATE TABLE `api_keys` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`prefix` text NOT NULL,
	`hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_used_at` integer,
	`revoked_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `api_keys_hash_unique` ON `api_keys` (`hash`);--> statement-breakpoint
CREATE TABLE `history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` integer NOT NULL,
	`source` text NOT NULL,
	`kind` text NOT NULL,
	`format` text NOT NULL,
	`filename` text NOT NULL,
	`post_id` text NOT NULL,
	`post_url` text NOT NULL,
	`handle` text NOT NULL,
	`is_custom` integer DEFAULT false NOT NULL,
	`storage_key` text,
	`bytes` integer
);
--> statement-breakpoint
CREATE INDEX `history_created_idx` ON `history` (`created_at`);--> statement-breakpoint
CREATE TABLE `presets` (
	`name` text PRIMARY KEY NOT NULL,
	`style` text NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL
);
