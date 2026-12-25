import Svg, { Path } from "react-native-svg";
import { color } from "./theme";

const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const shapes = {
  status: `M8.9 3h6.2a2.4 2.4 0 0 1 2.4 2.4v1.7a2.4 2.4 0 0 1-2.4 2.4H8.9a2.4 2.4 0 0 1-2.4-2.4V5.4A2.4 2.4 0 0 1 8.9 3zM12 9.5v5${circle(12, 17.8, 3.2)}`,
  tests: `${circle(12, 14, 7)}M12 14v-3.6M9.8 3h4.4M12 3v4`,
  history: "M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5M12 8v4.4l3 1.9",
  settings: `M4 8h8.6M17.4 8H20M4 16h2.6M11.4 16H20${circle(15, 8, 2.4)}${circle(9, 16, 2.4)}`,
  balance: `M4 9.5h16M12 9.5l4.2 9.5H7.8z${circle(12, 5, 1.6)}`,
  drive: "M4 12h16M16 8l4 4-4 4M8 8l-4 4 4 4",
  charge: "M13.2 3L6 13.4h5.2L10.6 21 18 10.4h-5.2z",
  mission: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  back: "M15 5l-7 7 7 7",
  bluetooth: "M7 7.8l10 8.4-5 4.3v-17l5 4.3-10 8.4",
  check: "M5.2 12.4l4.8 4.8L19 7",
  cross: "M7 7l10 10M17 7L7 17",
  gap: "M12 5v8.5M12 18.2v.1",
};
export type IconName = keyof typeof shapes;
export function Icon({
  name,
  size = 26,
  tint = color.ink,
  weight = 2,
}: {
  name: IconName;
  size?: number;
  tint?: string;
  weight?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={shapes[name]}
        fill="none"
        stroke={tint}
        strokeWidth={weight}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
