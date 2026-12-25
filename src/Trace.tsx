import { useEffect } from "react";
import Animated, {
  useAnimatedProps,
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { color } from "./theme";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const points = 120,
  end = 340,
  frame = 1000 / 60;
const blank = () => new Array<number>(points).fill(0);

/**
 * The signature of the app: tilt over the last two seconds. With a measurement it
 * glides to the measured angle without overshooting, so nothing on screen is
 * invented. Without one it hangs loose: `grip` holds it at an angle and letting
 * go makes it swing and settle.
 */
export function Trace({
  angle,
  width,
  height,
  start = 0,
  grip,
  tint = color.lime,
  weight = 7,
  bare = false,
}: {
  angle: number | null;
  width: number;
  height: number;
  start?: number;
  grip?: SharedValue<number | null>;
  tint?: string;
  weight?: number;
  /** Line only, stretched to the given size. */
  bare?: boolean;
}) {
  const calm = useReducedMotion();
  const goal = useSharedValue(angle ?? 0);
  const loose = useSharedValue(angle === null);
  const motion = useSharedValue({
    at: calm ? 0 : start,
    speed: 0,
    spare: 0,
    still: 0,
    trace: blank(),
  });
  useEffect(() => {
    goal.set(angle ?? 0);
    loose.set(angle === null);
  }, [angle, goal, loose]);
  useFrameCallback(({ timeSincePreviousFrame }) => {
    const free = loose.get(),
      held = free ? (grip?.get() ?? null) : null,
      to = held ?? goal.get(),
      now = motion.get();
    const resting = Math.abs(now.at - to) < 0.02 && Math.abs(now.speed) < 0.02;
    if (resting && now.still > points) return;
    motion.modify((m) => {
      "worklet";
      m.still = resting ? m.still : 0;
      m.spare += Math.min(100, timeSincePreviousFrame ?? 0);
      while (m.spare >= frame) {
        m.spare -= frame;
        m.still++;
        const pull = free && held === null ? 55 : 160,
          drag = held !== null ? 17 : free ? 4.2 : 25.3;
        m.speed += ((to - m.at) * pull - m.speed * drag) / 60;
        m.at += m.speed / 60;
        m.trace.push(Math.max(-38, Math.min(38, m.at)));
        m.trace.shift();
      }
      return m;
    });
  });
  const d = useDerivedValue(() => {
    const { trace } = motion.get();
    let out = "";
    for (let i = 0; i < points; i++)
      out +=
        (i ? "L" : "M") +
        ((i * end) / (points - 1)).toFixed(1) +
        " " +
        (90 - trace[i] * 2.3).toFixed(1);
    return out;
  });
  const line = useAnimatedProps(() => ({ d: d.get() }));
  const size = useDerivedValue(() =>
    withSpring((grip?.get() ?? null) === null ? 12 : 17, {
      damping: 13,
      stiffness: 260,
    }),
  );
  const dot = useAnimatedProps(() => ({
    cy: 90 - motion.get().trace[points - 1] * 2.3,
    r: size.get(),
  }));
  return (
    <Svg
      width={width}
      height={height}
      viewBox={`0 0 ${bare ? end : 390} 180`}
      preserveAspectRatio={bare ? "none" : "xMidYMid meet"}
    >
      {!bare && (
        <Path d="M0 90H390" stroke={color.rail} strokeWidth={2} fill="none" />
      )}
      <AnimatedPath
        animatedProps={line}
        fill="none"
        stroke={tint}
        strokeWidth={weight}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {!bare && <AnimatedCircle animatedProps={dot} cx={end} fill={tint} />}
    </Svg>
  );
}
