CREATE TABLE `player_grants` (
	`id` varchar(36) NOT NULL,
	`userId` int NOT NULL,
	`rewardId` varchar(48) NOT NULL,
	`reason` varchar(240),
	`grantedBy` int NOT NULL,
	`expiresAt` timestamp,
	`revokedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `player_grants_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `player_inbox_messages` (
	`id` varchar(36) NOT NULL,
	`userId` int NOT NULL,
	`kind` enum('notice','warning','gift') NOT NULL DEFAULT 'notice',
	`title` varchar(100) NOT NULL,
	`body` text NOT NULL,
	`giftXp` int NOT NULL DEFAULT 0,
	`giftRewardId` varchar(48),
	`sentBy` int NOT NULL,
	`readAt` timestamp,
	`claimedAt` timestamp,
	`expiresAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `player_inbox_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `users` MODIFY COLUMN `role` enum('user','moderator','admin') NOT NULL DEFAULT 'user';--> statement-breakpoint
ALTER TABLE `users` ADD `tokenVersion` int DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `suspendedUntil` timestamp;--> statement-breakpoint
ALTER TABLE `users` ADD `chatMutedUntil` timestamp;--> statement-breakpoint
ALTER TABLE `users` ADD `chatMuteReason` varchar(300);--> statement-breakpoint
ALTER TABLE `users` ADD `adminNotes` text;