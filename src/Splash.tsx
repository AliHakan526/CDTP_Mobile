import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { Trace } from "./Trace";
import { color, font } from "./theme";

const ease = Easing.bezier(0.7, 0, 0.15, 1);
/**
 * The oscillation settles, then the whole panel becomes the status card.
 * `rest` is that card's height, 0 when the app opens on another page.
 */
export function Splash({
  width,
  height,
  rest,
  onReveal,
  onEnd,
}: {
  width: number;
  height: number;
  rest: number;
  onReveal: () => void;
  onEnd: () => void;
}) {
  const calm = useReducedMotion();
  const open = useSharedValue(0);
  const wait = calm ? 700 : 2500;
  useEffect(() => {
    const timer = setTimeout(onReveal, wait);
    open.set(
      withDelay(
        wait,
        withTiming(1, { duration: calm ? 1 : 800, easing: ease }, (done) => {
          if (done) scheduleOnRN(onEnd);
        }),
      ),
    );
    return () => clearTimeout(timer);
  }, [calm, onEnd, onReveal, open, wait]);
  const panel = useAnimatedStyle(() => ({
    height: height + (rest - height) * open.get(),
    borderBottomLeftRadius: 44 * open.get(),
    borderBottomRightRadius: 44 * open.get(),
  }));
  const wave = useAnimatedStyle(() => ({
    bottom: height * 0.41 + (traceBottom - height * 0.41) * open.get(),
  }));
  const words = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - open.get() * 4),
  }));
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          bottom: undefined,
          overflow: "hidden",
          backgroundColor: color.forest,
        },
        panel,
      ]}
    >
      <Animated.View style={[{ position: "absolute", left: 0 }, wave]}>
        <Trace
          angle={null}
          start={36}
          width={width}
          height={(width * 180) / 390}
        />
      </Animated.View>
      <Animated.View
        style={[
          { position: "absolute", left: 32, bottom: height * 0.11 },
          words,
        ]}
      >
        <View accessible accessibilityLabel="Denge, ÇDTP projesi">
          <Animated.Text
            entering={FadeInDown.delay(calm ? 0 : 1050).duration(520)}
            style={{
              fontFamily: font.bold,
              fontSize: 76,
              lineHeight: 88,
              letterSpacing: -4,
              color: "#FFFFFF",
            }}
          >
            Denge
          </Animated.Text>
          <Animated.View
            entering={FadeInDown.delay(calm ? 0 : 1250).duration(520)}
          >
            <Text
              style={{
                fontFamily: font.medium,
                fontSize: 20,
                color: color.mint,
              }}
            >
              ÇDTP projesi
            </Text>
          </Animated.View>
        </View>
      </Animated.View>
    </Animated.View>
  );
}
/** Distance of the trace from the bottom of the status card. */
export const traceBottom = 14;
