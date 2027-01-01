CREATE TABLE IF NOT EXISTS `user_friendships` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userLowId` int NOT NULL,
	`userHighId` int NOT NULL,
	`requesterId` int NOT NULL,
	`status` enum('pending','accepted','blocked') NOT NULL DEFAULT 'pending',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `user_friendships_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_user_friendships_pair` UNIQUE(`userLowId`,`userHighId`),
	INDEX `idx_user_friendships_low` (`userLowId`,`status`),
	INDEX `idx_user_friendships_high` (`userHighId`,`status`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `user_sync_meta` (
	`userId` int NOT NULL,
	`syncVersion` int NOT NULL DEFAULT 1,
	`deletedPartnersJson` text,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `user_sync_meta_userId` PRIMARY KEY(`userId`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `daily_crash_rollups` (
	`id` int AUTO_INCREMENT NOT NULL,
	`dayKey` varchar(10) NOT NULL,
	`platform` varchar(16) NOT NULL,
	`appVersion` varchar(24) NOT NULL,
	`kind` varchar(20) NOT NULL,
	`fatal` int NOT NULL DEFAULT 0,
	`fingerprint` varchar(64) NOT NULL,
	`sampleMessage` varchar(180) NOT NULL,
	`hits` int NOT NULL DEFAULT 1,
	`firstSeenAt` timestamp NOT NULL DEFAULT (now()),
	`lastSeenAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `daily_crash_rollups_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_crash_day_plat_ver_fp` UNIQUE(`dayKey`,`platform`,`appVersion`,`fingerprint`),
	INDEX `idx_crash_day_key` (`dayKey`)
);
