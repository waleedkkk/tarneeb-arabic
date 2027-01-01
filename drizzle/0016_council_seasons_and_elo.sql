CREATE TABLE IF NOT EXISTS `season_scores` (
	`id` int AUTO_INCREMENT NOT NULL,
	`seasonId` int NOT NULL,
	`userId` int NOT NULL,
	`seasonXp` int NOT NULL DEFAULT 0,
	`rating` int NOT NULL DEFAULT 1200,
	`peakRating` int NOT NULL DEFAULT 1200,
	`onlineMatches` int NOT NULL DEFAULT 0,
	`onlineWins` int NOT NULL DEFAULT 0,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `season_scores_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_season_scores_season_user` UNIQUE(`seasonId`,`userId`),
	INDEX `idx_season_scores_rank` (`seasonId`,`rating`,`seasonXp`)
);
