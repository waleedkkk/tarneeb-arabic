CREATE INDEX `idx_users_last_signed_in` ON `users` (`lastSignedIn`);--> statement-breakpoint
CREATE INDEX `idx_users_created_at` ON `users` (`createdAt`);--> statement-breakpoint
CREATE INDEX `idx_custom_partners_user_id` ON `custom_partners` (`userId`);--> statement-breakpoint
CREATE INDEX `idx_player_progress_xp_updated` ON `player_progress` (`totalXp`,`updatedAt`);--> statement-breakpoint
CREATE INDEX `idx_admin_audit_created_action` ON `admin_audit_logs` (`createdAt`,`action`);--> statement-breakpoint
CREATE INDEX `idx_player_grants_user_id` ON `player_grants` (`userId`);--> statement-breakpoint
CREATE INDEX `idx_player_inbox_user_id` ON `player_inbox_messages` (`userId`);--> statement-breakpoint
CREATE INDEX `idx_chat_unmatched_status_hits` ON `chat_unmatched_messages` (`status`,`hits`);
