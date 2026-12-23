CREATE TABLE `stash_api_token` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `stash_user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `stash_feed` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`url` text NOT NULL,
	`site_url` text,
	`etag` text,
	`last_modified` text,
	`last_fetched_at` text,
	`last_status` text,
	`last_error` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stash_feed_url_unique` ON `stash_feed` (`url`);--> statement-breakpoint
CREATE INDEX `stash_feed_fetched_idx` ON `stash_feed` (`last_fetched_at`);--> statement-breakpoint
CREATE TABLE `stash_item` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`feed_id` integer NOT NULL,
	`guid` text NOT NULL,
	`url` text NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`image_url` text,
	`published_at` text NOT NULL,
	`read_at` text,
	FOREIGN KEY (`feed_id`) REFERENCES `stash_feed`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stash_item_guid_idx` ON `stash_item` (`feed_id`,`guid`);--> statement-breakpoint
CREATE INDEX `stash_item_published_idx` ON `stash_item` (`published_at`);--> statement-breakpoint
CREATE INDEX `stash_item_unread_idx` ON `stash_item` (`read_at`);--> statement-breakpoint
CREATE TABLE `stash_push_subscription` (
	`endpoint` text PRIMARY KEY NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`sent_unread` integer
);
--> statement-breakpoint
CREATE TABLE `stash_saved` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`url` text NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`image_url` text,
	`duration` integer,
	`added_at` text NOT NULL,
	`archived_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stash_saved_url_unique` ON `stash_saved` (`url`);--> statement-breakpoint
CREATE INDEX `stash_saved_list_idx` ON `stash_saved` (`archived_at`,`added_at`);--> statement-breakpoint
CREATE TABLE `stash_session` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`expires_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `stash_user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `stash_session_user_idx` ON `stash_session` (`user_id`);--> statement-breakpoint
CREATE TABLE `stash_sync_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`feed_id` integer NOT NULL,
	`at` text NOT NULL,
	`status` text NOT NULL,
	`http_status` integer,
	`items_added` integer DEFAULT 0 NOT NULL,
	`error` text,
	`ms` integer NOT NULL,
	`colo` text,
	FOREIGN KEY (`feed_id`) REFERENCES `stash_feed`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `stash_sync_log_feed_idx` ON `stash_sync_log` (`feed_id`,`at`);--> statement-breakpoint
CREATE INDEX `stash_sync_log_at_idx` ON `stash_sync_log` (`at`);--> statement-breakpoint
CREATE TABLE `stash_user` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stash_user_email_unique` ON `stash_user` (`email`);--> statement-breakpoint
CREATE TABLE `stash_video_position` (
	`video_id` text PRIMARY KEY NOT NULL,
	`seconds` integer NOT NULL,
	`updated_at` text NOT NULL
);
