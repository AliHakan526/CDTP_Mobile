import { useEffect, type ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  ZoomIn,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { Icon, type IconName } from "./icons";
import { color, font } from "./theme";

export const css = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  title: {
    fontFamily: font.bold,
    fontSize: 32,
    letterSpacing: -1,
    color: color.ink,
  },
  name: {
    fontFamily: font.bold,
    fontSize: 20,
    letterSpacing: -0.4,
    color: color.ink,
  },
  text: {
    fontFamily: font.text,
    fontSize: 15,
    lineHeight: 21,
    color: color.muted,
  },
  value: {
    fontFamily: font.bold,
    fontSize: 16,
    color: color.ink,
    fontVariant: ["tabular-nums"],
  },
  card: { padding: 20, borderRadius: 26, backgroundColor: color.card, gap: 14 },
  button: {
    height: 62,
    borderRadius: 31,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "center",
  },
});

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Anything tappable gives a little under the finger and springs back. */
export function Press({
  style,
  ...props
}: Omit<PressableProps, "style"> & { style?: StyleProp<ViewStyle> }) {
  const scale = useSharedValue(1);
  const motion = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));
  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...props}
      onPressIn={() => scale.set(withTiming(0.955, { duration: 90 }))}
      onPressOut={() =>
        scale.set(withSpring(1, { damping: 11, stiffness: 320 }))
      }
      style={[style, motion]}
    />
  );
}

const tones = {
  lime: [color.lime, color.ink],
  forest: [color.forest, "#FFFFFF"],
  card: [color.card, color.ink],
  ground: [color.ground, color.ink],
};
export function Button({
  text,
  go,
  tone = "lime",
}: {
  text: string;
  go: () => void;
  tone?: keyof typeof tones;
}) {
  const [back, ink] = tones[tone];
  return (
    <Press onPress={go} style={[css.button, { backgroundColor: back }]}>
      <Text style={{ fontFamily: font.bold, fontSize: 18, color: ink }}>
        {text}
      </Text>
    </Press>
  );
}

export function Options({
  items,
  value,
  set,
  on = "card",
}: {
  items: string[];
  value: number;
  set: (i: number) => void;
  /** Surface the choices sit on. */
  on?: "card" | "ground";
}) {
  return (
    <View style={css.wrap}>
      {items.map((text, i) => (
        <Press
          key={text}
          accessibilityState={{ selected: value === i }}
          onPress={() => set(i)}
          style={{
            height: 46,
            paddingHorizontal: 17,
            borderRadius: 23,
            justifyContent: "center",
            backgroundColor:
              value === i
                ? color.forest
                : on === "card"
                  ? color.ground
                  : color.card,
          }}
        >
          <Text
            style={{
              fontFamily: font.bold,
              fontSize: 15,
              color: value === i ? "#FFFFFF" : color.ink,
            }}
          >
            {text}
          </Text>
        </Press>
      ))}
    </View>
  );
}

export function Line({
  name,
  value,
  tint = color.ink,
}: {
  name: string;
  value: string;
  tint?: string;
}) {
  return (
    <View style={css.row}>
      <Text style={[css.text, { flex: 1 }]}>{name}</Text>
      <Text style={[css.value, { color: tint }]}>{value}</Text>
    </View>
  );
}

/** Content settles into place, one after the other. */
export function Rise({
  order = 0,
  style,
  children,
}: {
  order?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <Animated.View
      entering={FadeInDown.duration(480)
        .delay(order * 65)
        .easing(Easing.bezier(0.2, 0.8, 0.2, 1))
        .withInitialValues({ opacity: 0, transform: [{ translateY: 16 }] })}
      style={style}
    >
      {children}
    </Animated.View>
  );
}

/** A path that writes itself once. `length` only has to exceed the real one. */
export function Draw({
  d,
  width,
  height,
  tint,
  weight,
  length,
  delay = 250,
}: {
  d: string;
  width: number;
  height: number;
  tint: string;
  weight: number;
  length: number;
  delay?: number;
}) {
  const left = useSharedValue(length);
  useEffect(() => {
    left.set(
      withDelay(
        delay,
        withTiming(0, { duration: 900, easing: Easing.out(Easing.cubic) }),
      ),
    );
  }, [left, delay]);
  const motion = useAnimatedProps(() => ({ strokeDashoffset: left.get() }));
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <AnimatedPath
        animatedProps={motion}
        d={d}
        fill="none"
        stroke={tint}
        strokeWidth={weight}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={[length, length]}
      />
    </Svg>
  );
}

export function Pulse({
  tint,
  still = false,
}: {
  tint: string;
  still?: boolean;
}) {
  const calm = useReducedMotion() || still;
  const glow = useSharedValue(1);
  useEffect(() => {
    glow.set(
      calm
        ? withTiming(1)
        : withRepeat(withTiming(0.25, { duration: 600 }), -1, true),
    );
  }, [calm, glow]);
  const motion = useAnimatedStyle(() => ({ opacity: glow.get() }));
  return (
    <Animated.View
      style={[
        { width: 8, height: 8, borderRadius: 4, backgroundColor: tint },
        motion,
      ]}
    />
  );
}

export function Progress({ value }: { value: number }) {
  const done = useSharedValue(0);
  useEffect(() => {
    done.set(
      withTiming(Math.min(1, Math.max(0, value)), {
        duration: 160,
        easing: Easing.linear,
      }),
    );
  }, [value, done]);
  const motion = useAnimatedStyle(() => ({ width: `${done.get() * 100}%` }));
  return (
    <View
      style={{
        height: 12,
        borderRadius: 6,
        overflow: "hidden",
        backgroundColor: color.soft,
      }}
    >
      <Animated.View
        style={[
          { height: 12, borderRadius: 6, backgroundColor: color.ok },
          motion,
        ]}
      />
    </View>
  );
}

const verdicts: Record<string, [IconName, string, string]> = {
  Başarılı: ["check", color.lime, color.ink],
  Başarısız: ["cross", color.warn, "#FFFFFF"],
};
/** Test result, stamped rather than just shown. */
export function Verdict({ status }: { status: string }) {
  const [icon, back, ink] = verdicts[status] ?? [
    "gap",
    color.forest,
    color.lime,
  ];
  return (
    <View style={{ gap: 14 }}>
      <Animated.View
        key={status}
        entering={ZoomIn.springify().damping(12).stiffness(190)}
        style={{
          width: 84,
          height: 84,
          borderRadius: 42,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: back,
        }}
      >
        {icon === "check" ? (
          <Draw
            d="M13 31l12 12 23-26"
            width={60}
            height={60}
            tint={ink}
            weight={6}
            length={60}
          />
        ) : (
          <Icon name={icon} size={50} tint={ink} weight={2.4} />
        )}
      </Animated.View>
      <Rise order={2}>
        <Text
          style={{
            fontFamily: font.medium,
            fontSize: 44,
            letterSpacing: -2,
            color: color.ink,
          }}
        >
          {status}
        </Text>
      </Rise>
    </View>
  );
}

export function Metric({
  name,
  value,
  unit = "",
  on = false,
}: {
  name: string;
  value: string;
  unit?: string;
  on?: boolean;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${name} ${value} ${unit}`}
      style={{
        flex: 1,
        padding: 15,
        borderRadius: 22,
        gap: 6,
        backgroundColor: on ? color.lime : color.card,
      }}
    >
      <Text
        style={[css.text, { fontSize: 14 }, on && { color: color.ink }]}
        numberOfLines={1}
      >
        {name}
      </Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{
          fontFamily: font.medium,
          fontSize: 21,
          lineHeight: 27,
          letterSpacing: -0.5,
          fontVariant: ["tabular-nums"],
          color: color.ink,
        }}
      >
        {value}
        {unit ? (
          <Text style={{ fontSize: 13, letterSpacing: 0, color: color.muted }}>
            {" " + unit}
          </Text>
        ) : null}
      </Text>
    </View>
  );
}

const tabs: [string, IconName][] = [
  ["Durum", "status"],
  ["Testler", "tests"],
  ["Geçmiş", "history"],
  ["Ayarlar", "settings"],
];
export function Tabs({
  value,
  width,
  bottom,
  go,
}: {
  value: number;
  width: number;
  bottom: number;
  go: (i: number) => void;
}) {
  const slot = width / tabs.length;
  const at = useSharedValue(value);
  useEffect(() => {
    at.set(withSpring(value, { damping: 15, stiffness: 210 }));
  }, [value, at]);
  const motion = useAnimatedStyle(() => ({
    transform: [{ translateX: slot * (at.get() + 0.5) - 3 }],
  }));
  return (
    <View
      accessibilityRole="tablist"
      style={{
        backgroundColor: color.card,
        paddingBottom: Math.max(14, bottom),
      }}
    >
      <View style={{ flexDirection: "row" }}>
        {tabs.map(([name, icon], i) => {
          const tint = value === i ? color.ok : color.muted;
          return (
            <Press
              key={name}
              accessibilityRole="tab"
              accessibilityState={{ selected: value === i }}
              onPress={() => go(i)}
              style={{
                flex: 1,
                height: 62,
                gap: 3,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name={icon} tint={tint} />
              <Text
                style={{ fontFamily: font.medium, fontSize: 12, color: tint }}
              >
                {name}
              </Text>
            </Press>
          );
        })}
      </View>
      <Animated.View
        style={[
          { width: 6, height: 6, borderRadius: 3, backgroundColor: color.ok },
          motion,
        ]}
      />
    </View>
  );
}
