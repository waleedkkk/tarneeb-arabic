CREATE TABLE `daily_telemetry_rollups` (
	`id` int AUTO_INCREMENT NOT NULL,
	`dayKey` varchar(10) NOT NULL,
	`platform` varchar(16) NOT NULL,
	`event` varchar(40) NOT NULL,
	`hits` int NOT NULL DEFAULT 1,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `daily_telemetry_rollups_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_telemetry_day_platform_event` UNIQUE(`dayKey`,`platform`,`event`)
);
--> statement-breakpoint
CREATE INDEX `idx_telemetry_day_key` ON `daily_telemetry_rollups` (`dayKey`);
