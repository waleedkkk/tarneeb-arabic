ALTER TABLE `admin_game_config` ADD `configVersion` int DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `admin_game_config` ADD `configJson` text;