import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { AVATAR_FRAMES, type AvatarFrameId } from "@/lib/tarneeb/progression/cosmetics";

/** حلقة إطار الصورة: بلا إطار تُبقي النمط الافتراضي الممرّر. */
export function AvatarFrameRing({ frame, style, children }: { frame: AvatarFrameId | null; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const def = frame ? AVATAR_FRAMES[frame] : null;
  return (
    <View
      accessibilityLabel={def ? `إطار ${def.label}` : undefined}
      style={[style, def && { borderColor: def.color, backgroundColor: def.glow }, def && styles.framed]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  framed: { borderWidth: 3 },
});
