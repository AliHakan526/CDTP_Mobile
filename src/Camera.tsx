import { requireNativeViewManager } from "expo-modules-core";
import { useEffect, useState } from "react";
import {
  Platform,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from "react-native";
import Animated, {
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import type { Box } from "./engine";
import { GoCamera } from "./GoCamera";
import type { Track, View as Lens } from "./markers";
import { expoGo } from "./runtime";
import { color, font } from "./theme";
import { Pulse } from "./ui";

const Preview =
  !expoGo && (Platform.OS === "android" || Platform.OS === "ios")
    ? requireNativeViewManager<{
        style: object;
        record: string;
        onFrame: (e: {
          nativeEvent: { markers?: number[][]; focal?: number };
        }) => void;
        onIssue: (e: { nativeEvent: { message: string } }) => void;
      }>("RobotCamera")
    : null;
/** Marker detection exists only in the iOS module. */
export const tracks = !!Preview && Platform.OS === "ios";
export const zoneLabels = ["Hedef", "İstasyon"];

const pad = 9,
  arm = 20;
const corners = [
  { left: 0, top: 0, borderLeftWidth: 4, borderTopWidth: 4 },
  { right: 0, top: 0, borderRightWidth: 4, borderTopWidth: 4 },
  { right: 0, bottom: 0, borderRightWidth: 4, borderBottomWidth: 4 },
  { left: 0, bottom: 0, borderLeftWidth: 4, borderBottomWidth: 4 },
];
/** Corner frame that glides between detections and snaps on when one appears. */
function Lock({ box, tint }: { box: number[]; tint: string }) {
  const [x, y, w, h] = box;
  const at = useSharedValue(box);
  useEffect(() => {
    at.set(withTiming([x, y, w, h], { duration: 90 }));
  }, [at, x, y, w, h]);
  const motion = useAnimatedStyle(() => {
    const [left, top, width, height] = at.get();
    return {
      left: left - pad,
      top: top - pad,
      width: width + 2 * pad,
      height: height + 2 * pad,
    };
  });
  return (
    <Animated.View style={[{ position: "absolute" }, motion]}>
      <Animated.View
        entering={ZoomIn.springify()
          .damping(13)
          .stiffness(210)
          .withInitialValues({ transform: [{ scale: 1.35 }] })}
        style={StyleSheet.absoluteFill}
      >
        {corners.map((edge, i) => (
          <View
            key={i}
            style={[
              {
                position: "absolute",
                width: arm,
                height: arm,
                borderColor: tint,
              },
              edge,
            ]}
          />
        ))}
      </Animated.View>
    </Animated.View>
  );
}

export function Camera({
  zones,
  found,
  state,
  searching,
  record,
  choice,
  onSelect,
  onDraw,
  onMarkers,
  onIssue,
  height,
}: {
  zones: (Box | null)[];
  found: (Track | undefined)[];
  /** Tracking state in words. */
  state: string;
  searching: boolean;
  record: string;
  /** Zone being drawn: 2 target, 3 station, 0 none. */
  choice: number;
  onSelect: (box: Box) => void;
  /** Drawing has begun or ended, so the page must not scroll meanwhile. */
  onDraw: (active: boolean) => void;
  onMarkers: (markers: number[][], lens: Lens) => void;
  onIssue: (s: string) => void;
  height: number;
}) {
  const [size, setSize] = useState([1, 1]),
    [drag, setDrag] = useState<Box>();
  const point = (e: GestureResponderEvent) =>
    [e.nativeEvent.locationX / size[0], e.nativeEvent.locationY / size[1]].map(
      (n) => Math.min(1, Math.max(0, n)),
    );
  const box = (a: Box) => [
    Math.min(a[0], a[2]),
    Math.min(a[1], a[3]),
    Math.abs(a[2] - a[0]),
    Math.abs(a[3] - a[1]),
  ];
  const pixels = (b: Box) => b.map((n, i) => n * size[i % 2]);
  return (
    <View
      style={{
        height,
        backgroundColor: color.forest,
        overflow: "hidden",
        borderRadius: 32,
      }}
      onLayout={({ nativeEvent: { layout } }) =>
        setSize([layout.width, layout.height])
      }
    >
      {expoGo && <GoCamera record={record} onIssue={onIssue} />}
      {Preview && (
        <Preview
          style={StyleSheet.absoluteFill}
          record={record}
          onFrame={({ nativeEvent: { markers, focal } }) => {
            if (markers)
              onMarkers(markers, {
                aspect: size[0] / size[1],
                focal: focal ?? 0,
              });
          }}
          onIssue={(e) => onIssue(e.nativeEvent.message)}
        />
      )}
      <View
        style={StyleSheet.absoluteFill}
        onTouchStart={() => choice && !record && onDraw(true)}
        onTouchEnd={() => onDraw(false)}
        onTouchCancel={() => onDraw(false)}
        onStartShouldSetResponder={() => !!choice && !record}
        onResponderGrant={(e) => setDrag([...point(e), ...point(e)])}
        onResponderMove={(e) =>
          drag && setDrag([...drag.slice(0, 2), ...point(e)])
        }
        onResponderTerminationRequest={() => false}
        onResponderTerminate={() => setDrag(undefined)}
        onResponderRelease={(e) => {
          if (drag) {
            const b = box([...drag.slice(0, 2), ...point(e)]);
            if (b[2] > 0.04 && b[3] > 0.04) onSelect(b);
          }
          setDrag(undefined);
        }}
      >
        {zoneLabels.map((label, i) => {
          const b = drag && choice === i + 2 ? box(drag) : zones[i + 2];
          if (!b) return null;
          const [left, top, width, height] = pixels(b);
          return (
            <View
              pointerEvents="none"
              key={label}
              style={{
                position: "absolute",
                left,
                top,
                width,
                height,
                borderWidth: 2,
                borderRadius: 14,
                borderStyle: "dashed",
                borderColor: "#FFFFFF",
                backgroundColor: "#0B3A2D55",
              }}
            >
              <Text
                style={{
                  margin: 8,
                  fontFamily: font.bold,
                  fontSize: 13,
                  color: "#FFFFFF",
                }}
              >
                {label}
              </Text>
            </View>
          );
        })}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {found.map(
            (t, i) =>
              t && (
                <Lock
                  key={i}
                  box={pixels(t.box)}
                  tint={i ? "#FFFFFF" : color.lime}
                />
              ),
          )}
        </View>
      </View>
      <View
        pointerEvents="none"
        accessibilityLiveRegion="polite"
        style={{
          position: "absolute",
          left: 12,
          bottom: 12,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingVertical: 9,
          paddingHorizontal: 14,
          borderRadius: 20,
          backgroundColor: color.lime,
        }}
      >
        <Pulse tint={color.ink} still={!searching} />
        <Text style={{ fontFamily: font.bold, fontSize: 14, color: color.ink }}>
          {state}
        </Text>
      </View>
    </View>
  );
}
