import type { ComponentRef, ReactNode, Ref } from "react";
import { StyleSheet, View, type ScrollView } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { Icon } from "./icons";
import { color } from "./theme";
import { css, Press, Rise } from "./ui";

/** Height of the gathered bar, its title size and the scroll that gathers it. */
const slim = 46,
  small = 18,
  span = 56;

/**
 * A scrolling page whose title bar gathers into a slim one and stays on top.
 * Pages without a title only scroll.
 */
export function Page({
  ref,
  id,
  top,
  title,
  size,
  side,
  onBack,
  locked,
  children,
}: {
  ref: Ref<ComponentRef<typeof ScrollView>>;
  /** Changes with the page, so a new title enters instead of being swapped. */
  id: number;
  top: number;
  title?: string;
  size: number;
  side?: ReactNode;
  onBack?: () => void;
  /** The page holds still, for example while a zone is drawn. */
  locked?: boolean;
  children: ReactNode;
}) {
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    y.set(event.contentOffset.y);
  });
  const tall = top + (onBack ? 54 : 62);
  const along = (from: number, to: number) => {
    "worklet";
    return interpolate(y.get(), [0, span], [from, to], Extrapolation.CLAMP);
  };
  const bar = useAnimatedStyle(() => ({
    height: along(tall, top + slim),
    paddingTop: along(top + 6, top),
    // Pulled down, the bar follows the page instead of tearing off.
    transform: [{ translateY: Math.max(0, -y.get()) }],
  }));
  const edge = useAnimatedStyle(() => ({ opacity: along(-1, 1) }));
  const arrow = useAnimatedStyle(() => ({
    transform: [{ scale: along(1, 0.75) }],
  }));
  const words = useAnimatedStyle(() => ({
    transform: [
      { translateX: onBack ? along(0, -12) : 0 },
      {
        scale: interpolate(
          y.get(),
          [-160, 0, span],
          [1.08, 1, small / size],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));
  return (
    <View style={{ flex: 1 }}>
      <Animated.ScrollView
        ref={ref}
        onScroll={onScroll}
        scrollEventThrottle={16}
        scrollEnabled={!locked}
        keyboardShouldPersistTaps="handled"
        scrollIndicatorInsets={{ top: title ? slim : 0 }}
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        {!!title && <View style={{ height: tall }} />}
        {children}
      </Animated.ScrollView>
      {!!title && (
        <Animated.View
          style={[
            {
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              backgroundColor: color.ground,
            },
            bar,
          ]}
        >
          <Rise
            key={id}
            style={[css.row, { flex: 1, paddingHorizontal: onBack ? 16 : 24 }]}
          >
            {onBack && (
              <Animated.View style={[{ transformOrigin: "left" }, arrow]}>
                <Press
                  accessibilityLabel="Geri"
                  onPress={onBack}
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 24,
                    backgroundColor: color.card,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="back" size={24} />
                </Press>
              </Animated.View>
            )}
            <Animated.Text
              accessibilityRole="header"
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[
                css.title,
                {
                  flex: 1,
                  fontSize: size,
                  letterSpacing: size / -36,
                  transformOrigin: "left",
                },
                words,
              ]}
            >
              {title}
            </Animated.Text>
            {side}
          </Rise>
          <Animated.View
            style={[
              {
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                height: StyleSheet.hairlineWidth,
                backgroundColor: color.mint,
              },
              edge,
            ]}
          />
        </Animated.View>
      )}
    </View>
  );
}
