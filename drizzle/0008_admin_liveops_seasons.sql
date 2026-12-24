CREATE TABLE `admin_leaderboard_seasons` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(80) NOT NULL,
	`startedAt` timestamp NOT NULL DEFAULT (now()),
	`endedAt` timestamp,
	`topSnapshotJson` text,
	`createdBy` int,
	CONSTRAINT `admin_leaderboard_seasons_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `users` ADD `leaderboardHidden` int DEFAULT 0 NOT NULL;