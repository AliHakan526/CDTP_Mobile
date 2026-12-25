import React, { useState } from "react";
import {
  View,
  Text,
  Platform,
  StyleSheet,
  type GestureResponderEvent,
} from "react-native";
import { requireNativeViewManager } from "expo-modules-core";
import type { Box } from "./engine";
import { expoGo } from "./runtime";
import { GoCamera } from "./GoCamera";
const Preview =
  !expoGo && (Platform.OS === "android" || Platform.OS === "ios")
    ? requireNativeViewManager<{
        style: object;
        regions: string;
        record: string;
        onFrame: (e: { nativeEvent: { tracks: Box[]; key: string } }) => void;
        onIssue: (e: { nativeEvent: { message: string } }) => void;
      }>("RobotCamera")
    : null;
export const labels = ["Robot", "Kutu", "Hedef", "İstasyon"];
const colors = ["#44f5bd", "#ffe388", "#82cbff", "#ff995b"];
export function Camera({
  zones,
  tracks,
  record,
  choice,
  onSelect,
  onFrame,
  onIssue,
  tall,
}: {
  zones: (Box | null)[];
  tracks: Box[];
  record: string;
  choice: number;
  onSelect: (box: Box) => void;
  onFrame: (tracks: Box[]) => void;
  onIssue: (s: string) => void;
  tall: boolean;
}) {
  const [size, setSize] = useState([1, 1]),
    [drag, setDrag] = useState<Box>();
  const point = (e: GestureResponderEvent) =>
    [e.nativeEvent.locationX / size[0], e.nativeEvent.locationY / size[1]].map(
      (n) => Math.min(1, Math.max(0, n)),
    );
  const key = JSON.stringify(zones.slice(0, 2));
  const box = (a: Box) => [
    Math.min(a[0], a[2]),
    Math.min(a[1], a[3]),
    Math.abs(a[2] - a[0]),
    Math.abs(a[3] - a[1]),
  ];
  return (
    <View
      style={{
        height: tall ? 390 : 288,
        backgroundColor: "#112039",
        overflow: "hidden",
        borderRadius: 14,
      }}
      onLayout={({ nativeEvent: { layout } }) =>
        setSize([layout.width, layout.height])
      }
    >
      {expoGo && <GoCamera record={record} onIssue={onIssue} />}
      {Preview && (
        <Preview
          style={StyleSheet.absoluteFill}
          regions={key}
          record={record}
          onFrame={(e) => {
            if (e.nativeEvent.key === key) onFrame(e.nativeEvent.tracks);
          }}
          onIssue={(e) => onIssue(e.nativeEvent.message)}
        />
      )}
      <View
        style={StyleSheet.absoluteFill}
        onStartShouldSetResponder={() => !expoGo && !record}
        onResponderGrant={(e) => setDrag([...point(e), ...point(e)])}
        onResponderMove={(e) =>
          drag && setDrag([...drag.slice(0, 2), ...point(e)])
        }
        onResponderTerminationRequest={() => false}
        onResponderRelease={(e) => {
          if (drag) {
            const b = box([...drag.slice(0, 2), ...point(e)]);
            if (b[2] > 0.04 && b[3] > 0.04) onSelect(b);
          }
          setDrag(undefined);
        }}
      >
        {labels.map((label, i) => {
          const b =
            drag && i === choice ? box(drag) : i < 2 ? tracks[i] : zones[i];
          return b?.length ? (
            <View
              pointerEvents="none"
              key={label}
              style={{
                position: "absolute",
                left: size[0] * b[0],
                top: size[1] * b[1],
                width: size[0] * b[2],
                height: size[1] * b[3],
                borderWidth: 2,
                borderColor: colors[i],
              }}
            >
              <Text
                style={{
                  backgroundColor: colors[i],
                  alignSelf: "flex-start",
                  fontSize: 11,
                  color: "#112039",
                }}
              >
                {label}
              </Text>
            </View>
          ) : null;
        })}
      </View>
    </View>
  );
}
