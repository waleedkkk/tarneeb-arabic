import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import type { ContractHapticsStrength } from "./tarneeb/types";

const CONTRACT_HAPTIC_STYLES: Record<ContractHapticsStrength, Haptics.ImpactFeedbackStyle> = {
  "هادئة": Haptics.ImpactFeedbackStyle.Light,
  "متوازنة": Haptics.ImpactFeedbackStyle.Medium,
  "بارزة": Haptics.ImpactFeedbackStyle.Heavy,
};

export const haptic = {
  light: () => {
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  },
  success: () => {
    if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  },
  error: () => {
    if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  },
  contract: (strength: ContractHapticsStrength) => {
    if (Platform.OS !== "web") Haptics.impactAsync(CONTRACT_HAPTIC_STYLES[strength]);
  },
};
