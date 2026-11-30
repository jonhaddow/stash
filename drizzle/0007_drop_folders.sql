-- Drops the unused `folder` table and `feed.folder_id`. D1 can't turn foreign keys
-- off, and dropping `feed` cascade-deletes `item` and `sync_log` even with them
-- deferred, so those are copied aside (no foreign keys), dropped before `feed`, and
-- rebuilt after. Checked against a copy of the live data: no rows lost.
DROP TABLE `folder`;--> statement-breakpoint
CREATE TABLE `__new_feed` (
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
INSERT INTO `__new_feed`("id", "title", "url", "site_url", "etag", "last_modified", "last_fetched_at", "last_status", "last_error", "created_at") SELECT "id", "title", "url", "site_url", "etag", "last_modified", "last_fetched_at", "last_status", "last_error", "created_at" FROM `feed`;--> statement-breakpoint
CREATE TABLE `__old_item` AS SELECT * FROM `item`;--> statement-breakpoint
CREATE TABLE `__old_sync_log` AS SELECT * FROM `sync_log`;--> statement-breakpoint
DROP TABLE `item`;--> statement-breakpoint
DROP TABLE `sync_log`;--> statement-breakpoint
DROP TABLE `feed`;--> statement-breakpoint
ALTER TABLE `__new_feed` RENAME TO `feed`;--> statement-breakpoint
CREATE UNIQUE INDEX `feed_url_unique` ON `feed` (`url`);--> statement-breakpoint
CREATE INDEX `feed_fetched_idx` ON `feed` (`last_fetched_at`);--> statement-breakpoint
CREATE TABLE `item` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`feed_id` integer NOT NULL,
	`guid` text NOT NULL,
	`url` text NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`image_url` text,
	`published_at` text NOT NULL,
	`read_at` text,
	FOREIGN KEY (`feed_id`) REFERENCES `feed`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `item`("id", "feed_id", "guid", "url", "title", "kind", "image_url", "published_at", "read_at") SELECT "id", "feed_id", "guid", "url", "title", "kind", "image_url", "published_at", "read_at" FROM `__old_item`;--> statement-breakpoint
CREATE UNIQUE INDEX `item_guid_idx` ON `item` (`feed_id`,`guid`);--> statement-breakpoint
CREATE INDEX `item_published_idx` ON `item` (`published_at`);--> statement-breakpoint
CREATE INDEX `item_unread_idx` ON `item` (`read_at`);--> statement-breakpoint
CREATE TABLE `sync_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`feed_id` integer NOT NULL,
	`at` text NOT NULL,
	`status` text NOT NULL,
	`http_status` integer,
	`items_added` integer DEFAULT 0 NOT NULL,
	`error` text,
	`ms` integer NOT NULL,
	`colo` text,
	FOREIGN KEY (`feed_id`) REFERENCES `feed`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `sync_log`("id", "feed_id", "at", "status", "http_status", "items_added", "error", "ms", "colo") SELECT "id", "feed_id", "at", "status", "http_status", "items_added", "error", "ms", "colo" FROM `__old_sync_log`;--> statement-breakpoint
CREATE INDEX `sync_log_feed_idx` ON `sync_log` (`feed_id`,`at`);--> statement-breakpoint
CREATE INDEX `sync_log_at_idx` ON `sync_log` (`at`);--> statement-breakpoint
DROP TABLE `__old_item`;--> statement-breakpoint
DROP TABLE `__old_sync_log`;
