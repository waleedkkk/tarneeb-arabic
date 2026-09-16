CREATE TABLE `custom_partners` (
	`id` varchar(36) NOT NULL,
	`userId` int NOT NULL,
	`name` varchar(30) NOT NULL,
	`avatarKey` varchar(64) NOT NULL,
	`genome` text NOT NULL,
	`generation` int NOT NULL DEFAULT 0,
	`stagnantGenerations` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `custom_partners_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `player_profiles` (
	`userId` int NOT NULL,
	`name` varchar(30) NOT NULL,
	`avatarKey` varchar(64) NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `player_profiles_userId` PRIMARY KEY(`userId`)
);
