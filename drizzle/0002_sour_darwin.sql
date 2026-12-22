CREATE TABLE `player_progress` (
	`userId` int NOT NULL,
	`data` text NOT NULL,
	`totalXp` int NOT NULL DEFAULT 0,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `player_progress_userId` PRIMARY KEY(`userId`)
);
