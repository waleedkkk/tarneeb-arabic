CREATE TABLE `chat_unmatched_messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`textHash` varchar(64) NOT NULL,
	`text` varchar(120) NOT NULL,
	`addressee` varchar(16) NOT NULL DEFAULT 'table',
	`hits` int NOT NULL DEFAULT 1,
	`status` enum('new','reviewed','dismissed') NOT NULL DEFAULT 'new',
	`firstSeenAt` timestamp NOT NULL DEFAULT (now()),
	`lastSeenAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `chat_unmatched_messages_id` PRIMARY KEY(`id`),
	CONSTRAINT `chat_unmatched_messages_textHash_unique` UNIQUE(`textHash`)
);
