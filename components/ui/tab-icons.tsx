import { memo } from "react";
import Svg, { Circle, G, Line, Path, Rect } from "react-native-svg";
import { useAppTheme } from "@/lib/tarneeb/app-themes";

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
  focused?: boolean;
}

function buildGearOuterPath(teeth = 8, outerR = 9.4, innerR = 6.9): string {
  const step = (Math.PI * 2) / teeth;
  const pt = (radius: number, angle: number) =>
    `${(12 + radius * Math.cos(angle)).toFixed(2)} ${(12 + radius * Math.sin(angle)).toFixed(2)}`;
  const segments: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const base = i * step - Math.PI / 2;
    const p1 = pt(innerR, base - 0.27 * step);
    const p2 = pt(outerR, base - 0.17 * step);
    const p3 = pt(outerR, base + 0.17 * step);
    const p4 = pt(innerR, base + 0.27 * step);
    segments.push(`${i === 0 ? "M" : "L"}${p1}L${p2}L${p3}L${p4}`);
  }
  return `${segments.join("")}Z`;
}

const GEAR_OUTER_PATH = buildGearOuterPath();

// أيقونات SVG محلية بلا خطوط خارجية: خطوط الأيقونات الجاهزة كانت تفشل
// على الويب البطيء (fontfaceobserver timeout) وتمنع فتح اللعبة.
export const TabIcon = memo(function TabIcon({ name, color, size = 23, focused = false }: TabIconProps) {
  const appTheme = useAppTheme();
  const focusedCutoutColor =
    focused && appTheme.style.tabBarVariant === "floating-capsule"
      ? appTheme.style.tabActivePillBg
      : appTheme.colors.deepGreen;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      {name === "cards" && (
        <G>
          <Rect
            x="8.8"
            y="3.5"
            width="11.2"
            height="15.8"
            rx="2.4"
            transform="rotate(9 15 12)"
            fill={color}
            fillOpacity={focused ? 0.42 : 0.14}
            strokeWidth={focused ? 1.25 : 1.55}
          />
          <G transform="rotate(-7 10 12.5)">
            <Rect
              x="4.2"
              y="4.6"
              width="11.4"
              height="16"
              rx="2.4"
              fill={focused ? color : appTheme.colors.deepGreen}
              fillOpacity={focused ? 0.94 : 0.92}
              strokeWidth={focused ? 1.25 : 1.65}
            />
            <Path
              d="M9.9 8.6c-.9 1.6-3.1 2.7-3.1 4.4 0 1 .75 1.75 1.7 1.75.6 0 1.05-.3 1.4-.78-.12.9-.38 1.58-.86 2.13h1.72c-.48-.55-.74-1.23-.86-2.13.35.48.8.78 1.4.78.95 0 1.7-.75 1.7-1.75 0-1.7-2.2-2.8-3.1-4.4Z"
              fill={focused ? focusedCutoutColor : color}
              stroke="none"
            />
          </G>
        </G>
      )}
      {name === "chart" && (
        <G>
          <Path d="M3 20.6H21" strokeOpacity={0.45} strokeWidth={1.6} />
          <Rect
            x="4.2"
            y="13"
            width="4"
            height="7"
            rx="1.4"
            fill={color}
            fillOpacity={focused ? 0.68 : 0.12}
            strokeWidth={focused ? 1.1 : 1.6}
          />
          <Rect
            x="10"
            y="8.5"
            width="4"
            height="11.5"
            rx="1.4"
            fill={color}
            fillOpacity={focused ? 0.84 : 0.18}
            strokeWidth={focused ? 1.1 : 1.6}
          />
          <Rect
            x="15.8"
            y="4"
            width="4"
            height="16"
            rx="1.4"
            fill={color}
            fillOpacity={focused ? 1 : 0.24}
            strokeWidth={focused ? 1.1 : 1.6}
          />
        </G>
      )}
      {name === "book" && (
        <G>
          <Path
            d="M12 6.2C10.1 4.8 7.3 4.2 4 4.5v13.8c3.2-.2 5.9.5 8 2 2.1-1.5 4.8-2.2 8-2V4.5c-3.3-.3-6.1.3-8 1.7Z"
            fill={color}
            fillOpacity={focused ? 0.92 : 0.15}
            strokeWidth={focused ? 1.25 : 1.65}
          />
          <Line
            x1="12"
            y1="6.2"
            x2="12"
            y2="20.1"
            stroke={focused ? focusedCutoutColor : color}
            strokeWidth={focused ? 1.6 : 1.55}
          />
          <Path
            d="M6.6 9.5c1.3-.1 2.4.1 3.3.6M17.4 9.5c-1.3-.1-2.4.1-3.3.6"
            stroke={focused ? focusedCutoutColor : color}
            strokeOpacity={focused ? 0.65 : 0.55}
            strokeWidth={1.3}
          />
        </G>
      )}
      {name === "gear" && (
        <G>
          <Path
            d={GEAR_OUTER_PATH}
            fill={color}
            fillOpacity={focused ? 0.92 : 0.16}
            stroke={color}
            strokeWidth={focused ? 1.2 : 1.65}
            strokeLinejoin="round"
          />
          <Circle
            cx="12"
            cy="12"
            r="2.9"
            fill={focused ? focusedCutoutColor : "none"}
            stroke={focused ? focusedCutoutColor : color}
            strokeWidth={focused ? 0.8 : 1.7}
          />
        </G>
      )}
      {name === "profile" && (
        <G>
          <Circle
            cx="12"
            cy="12"
            r="9.2"
            fill={color}
            fillOpacity={focused ? 0.24 : 0.1}
            strokeWidth={focused ? 1.8 : 1.6}
          />
          <Circle
            cx="12"
            cy="9.2"
            r="2.8"
            fill={focused ? color : "none"}
            strokeWidth={focused ? 0.9 : 1.6}
          />
          <Path
            d={
              focused
                ? "M6.9 18.2c1.1-2.5 3-3.7 5.1-3.7s4 1.2 5.1 3.7a8.4 8.4 0 0 1-10.2 0Z"
                : "M6.9 18.2c1.1-2.5 3-3.7 5.1-3.7s4 1.2 5.1 3.7"
            }
            fill={focused ? color : "none"}
            strokeWidth={focused ? 1.05 : 1.6}
          />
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
          <Circle cx="9" cy="7" r="2.1" fill={appTheme.colors.ink} />
          <Circle cx="15" cy="12" r="2.1" fill={appTheme.colors.ink} />
          <Circle cx="8" cy="17" r="2.1" fill={appTheme.colors.ink} />
        </G>
      )}
    </Svg>
  );
});
