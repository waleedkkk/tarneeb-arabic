CREATE TABLE `evolved_personas` (
	`userId` int NOT NULL,
	`data` text NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `evolved_personas_userId` PRIMARY KEY(`userId`)
);
