CREATE TABLE `admin_media_assets` (
	`id` varchar(36) NOT NULL,
	`category` enum('music','sfx','image') NOT NULL,
	`originalName` varchar(160) NOT NULL,
	`storagePath` varchar(200) NOT NULL,
	`mimeType` varchar(64) NOT NULL,
	`sizeBytes` int NOT NULL,
	`sha256` varchar(64) NOT NULL,
	`uploadedBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `admin_media_assets_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `admin_music_tracks` (
	`id` varchar(64) NOT NULL,
	`title` varchar(80) NOT NULL,
	`maqam` varchar(80) NOT NULL,
	`subtitle` varchar(160) NOT NULL,
	`sourceType` enum('builtin','uploaded','url') NOT NULL,
	`mediaAssetId` varchar(36),
	`externalUrl` varchar(500),
	`enabled` int NOT NULL DEFAULT 1,
	`isDefault` int NOT NULL DEFAULT 0,
	`unlockLevel` int NOT NULL DEFAULT 1,
	`sortOrder` int NOT NULL DEFAULT 0,
	`stageTag` enum('any','home','match','tension') NOT NULL DEFAULT 'any',
	`updatedBy` int,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `admin_music_tracks_id` PRIMARY KEY(`id`)
);
