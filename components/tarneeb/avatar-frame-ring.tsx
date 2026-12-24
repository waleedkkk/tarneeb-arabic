import type { ReactNode } from "react";
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { getAvatarFrameAsset } from "@/lib/tarneeb/card-art";
import { AVATAR_FRAMES, type AvatarFrameId } from "@/lib/tarneeb/progression/cosmetics";

/** حلقة إطار الصورة: بلا إطار تُبقي النمط الافتراضي الممرّر؛ ومع إطار تعرض الحلقة الملكية الشفافة. */
export function AvatarFrameRing({ frame, style, children }: { frame: AvatarFrameId | null; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const def = frame ? AVATAR_FRAMES[frame] : null;
  const frameArt = frame ? getAvatarFrameAsset(frame) : null;
  return (
    <View
      accessibilityLabel={def ? `إطار ${def.label}` : undefined}
      style={[
        style,
        def && !frameArt ? { borderColor: def.color, backgroundColor: def.glow } : null,
        def && !frameArt ? styles.framed : null,
        def && frameArt ? styles.framedArt : null,
      ]}
    >
      {children}
      {frameArt ? (
        <View pointerEvents="none" style={styles.frameOverlay}>
          <Image
            source={frameArt}
            resizeMode="contain"
            style={styles.frameImage}
            accessible={false}
            importantForAccessibility="no"
            accessibilityElementsHidden
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  framed: { borderWidth: 3 },
  framedArt: {
    borderColor: "transparent",
    backgroundColor: "transparent",
    overflow: "visible",
  },
  frameOverlay: {
    position: "absolute",
    top: "-33%",
    left: "-33%",
    right: "-33%",
    bottom: "-33%",
    alignItems: "center",
    justifyContent: "center",
  },
  frameImage: {
    width: "100%",
    height: "100%",
  },
});
