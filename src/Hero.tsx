import { useRef, type ComponentRef, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useReducedMotion, useSharedValue } from "react-native-reanimated";
import { traceBottom } from "./Splash";
import { Trace } from "./Trace";
import { color } from "./theme";

/**
 * The status card. It never moves itself. While there is no robot the ball comes
 * to the finger and swings when let go, with a robot it only shows the tilt.
 */
export function Hero({
  angle,
  width,
  height,
  children,
}: {
  angle: number | null;
  width: number;
  height: number;
  children: ReactNode;
}) {
  const card = useRef<ComponentRef<typeof View>>(null);
  const calm = useReducedMotion();
  const grip = useSharedValue<number | null>(null);
  const trace = (width * 180) / 390;
  return (
    <Pressable
      ref={card}
      // The card is not a control, so its texts and link are read one by one.
      accessible={false}
      disabled={angle !== null || calm}
      onPressIn={({ nativeEvent }) =>
        card.current?.measureInWindow((_, top) => {
          const middle = top + height - traceBottom - trace / 2;
          const lift = ((middle - nativeEvent.pageY) * 390) / width / 2.3;
          grip.set(
            Math.sign(lift || 1) * Math.min(26, Math.max(12, Math.abs(lift))),
          );
        })
      }
      onPressOut={() => grip.set(null)}
      style={{
        height,
        overflow: "hidden",
        backgroundColor: color.forest,
        borderBottomLeftRadius: 44,
        borderBottomRightRadius: 44,
      }}
    >
      <View style={{ position: "absolute", left: 0, bottom: traceBottom }}>
        <Trace angle={angle} grip={grip} width={width} height={trace} />
      </View>
      {children}
    </Pressable>
  );
}
