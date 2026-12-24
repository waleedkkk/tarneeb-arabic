CREATE TABLE `player_campaign` (
	`userId` int NOT NULL,
	`data` text NOT NULL,
	`totalStars` int NOT NULL DEFAULT 0,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `player_campaign_userId` PRIMARY KEY(`userId`)
);
--> statement-breakpoint
CREATE TABLE `player_puzzles` (
	`userId` int NOT NULL,
	`data` text NOT NULL,
	`solvedCount` int NOT NULL DEFAULT 0,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `player_puzzles_userId` PRIMARY KEY(`userId`)
);
--> statement-breakpoint
CREATE TABLE `player_round_stats` (
	`userId` int NOT NULL,
	`data` mediumtext NOT NULL,
	`totalRounds` int NOT NULL DEFAULT 0,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `player_round_stats_userId` PRIMARY KEY(`userId`)
);
--> statement-breakpoint
ALTER TABLE `player_profiles` ADD `titleKey` varchar(24);