export const REWARD_IDS = [
  "title-rising",
  "frame-bronze",
  "back-arabesque",
  "title-table-owner",
  "frame-silver",
  "theme-desert",
  "back-second",
  "frame-gold",
  "title-master",
  "theme-second",
  "back-third",
  "frame-diamond",
  "title-sheikh",
] as const;

export type RewardId = (typeof REWARD_IDS)[number];
