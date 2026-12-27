import { APP_COLORS } from "@/lib/tarneeb/theme-tokens";
import { Image, Text, type ImageSourcePropType, type ImageStyle, type StyleProp, type TextStyle } from "react-native";
import Svg, { Circle, Line, Path, Polyline, Rect } from "react-native-svg";

export interface RoyalBadgeArtProps {
  source: ImageSourcePropType | null | undefined;
  fallback?: string;
  size: number;
  style?: StyleProp<ImageStyle>;
  fallbackStyle?: StyleProp<TextStyle>;
}

/**
 * يعرض شارة Royal Majlis النقطية عند توفرها، ويرتد إلى نص بديل آمن
 * في بيئات الاختبار التي لا تحتوي على محمّل أصول.
 */
export function RoyalBadgeArt({ source, fallback, size, style, fallbackStyle }: RoyalBadgeArtProps) {
  if (source) {
    return (
      <Image
        source={source}
        resizeMode="contain"
        style={[{ width: size, height: size }, style]}
        accessible={false}
        importantForAccessibility="no"
        accessibilityElementsHidden
      />
    );
  }
  if (!fallback) return null;
  return (
    <Text
      style={[{ fontSize: Math.max(11, Math.round(size * 0.72)) }, fallbackStyle]}
      accessible={false}
      importantForAccessibility="no"
      accessibilityElementsHidden
    >
      {fallback}
    </Text>
  );
}

export type RoyalSvgIconName =
  | "chat"
  | "scroll"
  | "sound-on"
  | "sound-off"
  | "music-on"
  | "music-off"
  | "settings"
  | "lock"
  | "check"
  | "globe"
  | "devices"
  | "help"
  | "share"
  | "trophy"
  | "crown"
  | "sparkle"
  | "flame"
  | "shield"
  | "shield-crack"
  | "replay"
  | "home"
  | "star-filled"
  | "star-outline";

export interface RoyalSvgIconProps {
  name: RoyalSvgIconName;
  size?: number;
  color?: string;
}

/**
 * أيقونات أدوات هندسية حادة بنمط المجلس الملكي (SVG خالص 24×24).
 */
export function RoyalSvgIcon({
  name,
  size = 18,
  color = APP_COLORS.goldPale,
}: RoyalSvgIconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      {name === "chat" && (
        <>
          <Path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
          <Line x1={8.5} y1={11.5} x2={8.51} y2={11.5} />
          <Line x1={12} y1={11.5} x2={12.01} y2={11.5} />
          <Line x1={15.5} y1={11.5} x2={15.51} y2={11.5} />
        </>
      )}
      {name === "scroll" && (
        <>
          <Path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
          <Polyline points="14 3 14 8 19 8" />
          <Line x1={9} y1={13} x2={15} y2={13} />
          <Line x1={9} y1={17} x2={13} y2={17} />
        </>
      )}
      {name === "sound-on" && (
        <>
          <Path d="M11 5L6 9H3v6h3l5 4V5Z" />
          <Path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <Path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        </>
      )}
      {name === "sound-off" && (
        <>
          <Path d="M11 5L6 9H3v6h3l5 4V5Z" />
          <Line x1={22} y1={9} x2={16} y2={15} />
          <Line x1={16} y1={9} x2={22} y2={15} />
        </>
      )}
      {name === "music-on" && (
        <>
          <Path d="M9 18V6l11-2v12" />
          <Circle cx={6.5} cy={18} r={2.5} />
          <Circle cx={17.5} cy={16} r={2.5} />
        </>
      )}
      {name === "music-off" && (
        <>
          <Path d="M9 18V6l11-2v12" />
          <Circle cx={6.5} cy={18} r={2.5} />
          <Circle cx={17.5} cy={16} r={2.5} />
          <Line x1={3} y1={3} x2={21} y2={21} />
        </>
      )}
      {name === "settings" && (
        <>
          <Circle cx={12} cy={12} r={3.2} />
          <Path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </>
      )}
      {name === "lock" && (
        <>
          <Rect x={5} y={11} width={14} height={10} rx={2} />
          <Path d="M8 11V7a4 4 0 0 1 8 0v4" />
          <Circle cx={12} cy={16} r={1} />
        </>
      )}
      {name === "check" && <Polyline points="20 6 9 17 4 12" />}
      {name === "globe" && (
        <>
          <Circle cx={12} cy={12} r={9} />
          <Path d="M3.6 9h16.8" />
          <Path d="M3.6 15h16.8" />
          <Path d="M12 3a13.5 13.5 0 0 0 0 18" />
          <Path d="M12 3a13.5 13.5 0 0 1 0 18" />
        </>
      )}
      {name === "devices" && (
        <>
          <Rect x={2} y={5} width={13} height={11} rx={1.8} />
          <Line x1={5} y1={19} x2={12} y2={19} />
          <Line x1={8.5} y1={16} x2={8.5} y2={19} />
          <Rect x={17} y={9} width={5} height={10} rx={1.2} />
          <Line x1={19.5} y1={16.5} x2={19.51} y2={16.5} />
        </>
      )}
      {name === "help" && (
        <>
          <Circle cx={12} cy={12} r={9} />
          <Path d="M9.5 9.2a2.6 2.6 0 0 1 5 .8c0 1.8-2.5 2.2-2.5 3.6" />
          <Line x1={12} y1={17.2} x2={12.01} y2={17.2} />
        </>
      )}
      {name === "share" && (
        <>
          <Circle cx={18} cy={5} r={2.5} />
          <Circle cx={6} cy={12} r={2.5} />
          <Circle cx={18} cy={19} r={2.5} />
          <Line x1={8.2} y1={13.2} x2={15.8} y2={17.8} />
          <Line x1={15.8} y1={6.2} x2={8.2} y2={10.8} />
        </>
      )}
      {name === "trophy" && (
        <>
          <Path d="M6 4h12v5a6 6 0 0 1-12 0V4Z" />
          <Path d="M6 6H4a2 2 0 0 0 2 4" />
          <Path d="M18 6h2a2 2 0 0 1-2 4" />
          <Line x1={12} y1={15} x2={12} y2={20} />
          <Line x1={8} y1={20} x2={16} y2={20} />
        </>
      )}
      {name === "crown" && (
        <>
          <Path d="M3 17.5L4.5 7.5L9.5 12L12 5L14.5 12L19.5 7.5L21 17.5H3Z" />
          <Line x1={4} y1={20.5} x2={20} y2={20.5} />
        </>
      )}
      {name === "sparkle" && (
        <Path
          d="M12 2L14.7 9.3L22 12L14.7 14.7L12 22L9.3 14.7L2 12L9.3 9.3L12 2Z"
          fill={color}
          stroke="none"
        />
      )}
      {name === "flame" && (
        <Path d="M12 2.5c.8 3.6 4.8 5.4 5.7 9.6A6 6 0 1 1 6.3 12c0-2.6 1.3-4.6 2.7-6.1-.1 1.7.8 2.9 1.9 3.2-.1-2.2.5-4.6 1.1-6.6Z" />
      )}
      {name === "shield" && (
        <Path d="M12 3l7.5 3v5.5c0 5-3.2 8.4-7.5 9.8-4.3-1.4-7.5-4.8-7.5-9.8V6L12 3Z" />
      )}
      {name === "shield-crack" && (
        <>
          <Path d="M12 3l7.5 3v5.5c0 5-3.2 8.4-7.5 9.8-4.3-1.4-7.5-4.8-7.5-9.8V6L12 3Z" />
          <Polyline points="12.6 5.2 10.4 10.1 13.8 12.4 11.2 17.6" />
        </>
      )}
      {name === "replay" && (
        <>
          <Path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" />
          <Polyline points="3.5 3.5 3.5 8.5 8.5 8.5" />
        </>
      )}
      {name === "home" && (
        <>
          <Path d="M3 10.5L12 3l9 7.5" />
          <Path d="M5.5 9.5V20h13V9.5" />
          <Path d="M9.5 20v-5.5h5V20" />
        </>
      )}
      {name === "star-filled" && (
        <Path
          d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5Z"
          fill={color}
        />
      )}
      {name === "star-outline" && (
        <Path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5Z" />
      )}
    </Svg>
  );
}
