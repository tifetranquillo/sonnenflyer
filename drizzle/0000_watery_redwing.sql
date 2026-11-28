CREATE TABLE `config` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `district` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`city` text,
	`center_lat` real NOT NULL,
	`center_lng` real NOT NULL,
	`polygon` text NOT NULL,
	`ring` integer DEFAULT 0 NOT NULL,
	`distance_from_center_m` integer DEFAULT 0 NOT NULL,
	`segment_count` integer DEFAULT 0 NOT NULL,
	`house_count` integer DEFAULT 0 NOT NULL,
	`length_m` integer DEFAULT 0 NOT NULL,
	`route_m` integer DEFAULT 0 NOT NULL,
	`score` integer DEFAULT 0 NOT NULL,
	`confidence` integer DEFAULT 0 NOT NULL,
	`est_minutes` integer DEFAULT 0 NOT NULL,
	`coverage_pct` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `district_ring_idx` ON `district` (`ring`);--> statement-breakpoint
CREATE TABLE `segment` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`street_id` integer NOT NULL,
	`osm_way_id` integer NOT NULL,
	`idx` integer NOT NULL,
	`geometry` text NOT NULL,
	`length_m` integer NOT NULL,
	`center_lat` real NOT NULL,
	`center_lng` real NOT NULL,
	`min_lat` real NOT NULL,
	`min_lng` real NOT NULL,
	`max_lat` real NOT NULL,
	`max_lng` real NOT NULL,
	`house_count` integer DEFAULT 0 NOT NULL,
	`building_mix` text DEFAULT '{}' NOT NULL,
	`avg_building_area_m2` integer DEFAULT 0 NOT NULL,
	`avg_levels` real DEFAULT 0 NOT NULL,
	`score` integer DEFAULT 0 NOT NULL,
	`score_breakdown` text DEFAULT '{}' NOT NULL,
	`confidence` integer DEFAULT 0 NOT NULL,
	`distance_from_center_m` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`last_visited_at` text,
	`note` text,
	`district_id` integer,
	`user_id` text DEFAULT 'me' NOT NULL,
	FOREIGN KEY (`street_id`) REFERENCES `street`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`district_id`) REFERENCES `district`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `segment_way_idx` ON `segment` (`osm_way_id`,`idx`);--> statement-breakpoint
CREATE INDEX `segment_street_idx` ON `segment` (`street_id`);--> statement-breakpoint
CREATE INDEX `segment_status_idx` ON `segment` (`status`);--> statement-breakpoint
CREATE INDEX `segment_district_idx` ON `segment` (`district_id`);--> statement-breakpoint
CREATE INDEX `segment_bbox_idx` ON `segment` (`min_lat`,`min_lng`,`max_lat`,`max_lng`);--> statement-breakpoint
CREATE TABLE `street` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`city` text,
	`postcode` text,
	`highway` text NOT NULL,
	`length_m` integer DEFAULT 0 NOT NULL,
	`house_count` integer DEFAULT 0 NOT NULL,
	`score` integer DEFAULT 0 NOT NULL,
	`distance_from_center_m` integer DEFAULT 0 NOT NULL,
	`ring` integer DEFAULT 0 NOT NULL,
	`district_id` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `street_name_city_idx` ON `street` (`name`,`city`);--> statement-breakpoint
CREATE INDEX `street_ring_idx` ON `street` (`ring`);--> statement-breakpoint
CREATE TABLE `walk` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`started_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')) NOT NULL,
	`ended_at` text,
	`duration_s` integer DEFAULT 0 NOT NULL,
	`paused_s` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`track` text DEFAULT '[]' NOT NULL,
	`distance_m` integer DEFAULT 0 NOT NULL,
	`last_point_at` integer,
	`flyers_distributed` integer DEFAULT 0 NOT NULL,
	`flyers_counted` integer DEFAULT 0 NOT NULL,
	`weather` text,
	`note` text,
	`district_id` integer,
	`planned_route` text DEFAULT '[]' NOT NULL,
	`user_id` text DEFAULT 'me' NOT NULL,
	FOREIGN KEY (`district_id`) REFERENCES `district`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `walk_started_idx` ON `walk` (`started_at`);--> statement-breakpoint
CREATE TABLE `walk_segment` (
	`walk_id` integer NOT NULL,
	`segment_id` integer NOT NULL,
	`source` text DEFAULT 'gps' NOT NULL,
	`covered_pct` integer DEFAULT 0 NOT NULL,
	`confirmed` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`walk_id`, `segment_id`),
	FOREIGN KEY (`walk_id`) REFERENCES `walk`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`segment_id`) REFERENCES `segment`(`id`) ON UPDATE no action ON DELETE cascade
);
