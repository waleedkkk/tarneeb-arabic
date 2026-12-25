CREATE TABLE `admin_config_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`configVersion` int NOT NULL,
	`configJson` mediumtext NOT NULL,
	`summary` varchar(240) NOT NULL,
	`actorUserId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `admin_config_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `admin_game_config` MODIFY COLUMN `configJson` mediumtext;