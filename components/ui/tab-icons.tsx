import { memo } from "react";
import Svg, { Circle, G, Line, Path, Rect } from "react-native-svg";
import { APP_COLORS } from "@/lib/tarneeb/theme-tokens";

export type TabIconName =
  | "cards"
  | "chart"
  | "book"
  | "gear"
  | "profile"
  | "people"
  | "image"
  | "sound"
  | "sliders";

interface TabIconProps {
  name: TabIconName;
  color: string;
  size?: number;
}

// أيقونات SVG محلية بلا خطوط خارجية: خطوط الأيقونات الجاهزة كانت تفشل
// على الويب البطيء (fontfaceobserver timeout) وتمنع فتح اللعبة.
export const TabIcon = memo(function TabIcon({ name, color, size = 23 }: TabIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      {name === "cards" && (
        <G>
          <Rect x="7.5" y="3.5" width="12" height="17" rx="2.5" fill={color} fillOpacity={0.22} />
          <Rect x="4.5" y="6.5" width="12" height="17" rx="2.5" />
          <Path d="M10.5 13.2c-1.5-1.7-4-1.3-4 .8 0 1.7 2.3 3.2 4 4.3 1.7-1.1 4-2.6 4-4.3 0-2.1-2.5-2.5-4-.8z" fill={color} stroke="none" />
        </G>
      )}
      {name === "chart" && (
        <G>
          <Line x1="4" y1="4" x2="4" y2="20" />
          <Line x1="4" y1="20" x2="20" y2="20" />
          <Line x1="8.5" y1="14" x2="8.5" y2="17" strokeWidth={2.6} />
          <Line x1="13" y1="9.5" x2="13" y2="17" strokeWidth={2.6} />
          <Line x1="17.5" y1="6" x2="17.5" y2="17" strokeWidth={2.6} />
        </G>
      )}
      {name === "book" && (
        <G>
          <Path d="M12 5.5C10 4 7 3.5 4 3.5v15c3 0 6 .5 8 2 2-1.5 5-2 8-2v-15c-3 0-6 .5-8 2z" />
          <Line x1="12" y1="5.5" x2="12" y2="20.5" />
        </G>
      )}
      {name === "gear" && (
        <G>
          <Circle cx="12" cy="12" r="3.2" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
            <Line
              key={angle}
              x1={12 + 5.6 * Math.cos((angle * Math.PI) / 180)}
              y1={12 + 5.6 * Math.sin((angle * Math.PI) / 180)}
              x2={12 + 8.4 * Math.cos((angle * Math.PI) / 180)}
              y2={12 + 8.4 * Math.sin((angle * Math.PI) / 180)}
              strokeWidth={2.2}
            />
          ))}
        </G>
      )}
      {name === "profile" && (
        <G>
          <Circle cx="12" cy="8" r="3.6" />
          <Path d="M5 20c.8-3.6 3.6-5.4 7-5.4s6.2 1.8 7 5.4" />
        </G>
      )}
      {name === "people" && (
        <G>
          <Circle cx="9" cy="8" r="3.2" />
          <Path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6" />
          <Circle cx="16.8" cy="9" r="2.5" />
          <Path d="M16 14.6c2.3.2 3.9 1.6 4.4 4" />
        </G>
      )}
      {name === "image" && (
        <G>
          <Rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
          <Circle cx="9" cy="10" r="1.6" />
          <Path d="M4.5 17.5l4.5-4.5 3 3 3.5-3.5 4 4" />
        </G>
      )}
      {name === "sound" && (
        <G>
          <Path d="M4 9.5v5h3.5L13 19V5L7.5 9.5H4z" fill={color} fillOpacity={0.22} />
          <Path d="M15.5 9.2a4 4 0 0 1 0 5.6" />
          <Path d="M18 6.8a7.4 7.4 0 0 1 0 10.4" />
        </G>
      )}
      {name === "sliders" && (
        <G>
          <Line x1="4" y1="7" x2="20" y2="7" />
          <Line x1="4" y1="12" x2="20" y2="12" />
          <Line x1="4" y1="17" x2="20" y2="17" />
          <Circle cx="9" cy="7" r="2.1" fill={APP_COLORS.ink} />
          <Circle cx="15" cy="12" r="2.1" fill={APP_COLORS.ink} />
          <Circle cx="8" cy="17" r="2.1" fill={APP_COLORS.ink} />
        </G>
      )}
    </Svg>
  );
});
