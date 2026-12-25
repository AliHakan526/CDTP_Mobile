import { CameraView } from "expo-camera";
import { File } from "expo-file-system";
import { useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { movie } from "./storage";

// Expo Go can record and replay video, but does not supply tracking frames.
export function GoCamera({
  record,
  onIssue,
}: {
  record: string;
  onIssue: (message: string) => void;
}) {
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const view = camera.current;
    if (!record || !ready || !view) return;
    let running = true;
    const finish = async () => {
      try {
        const clip = await view.recordAsync();
        if (!clip?.uri) throw new Error();
        new File(clip.uri).move(movie(Number(record)));
      } catch {
        onIssue("Video kaydedilemedi");
      } finally {
        running = false;
      }
    };
    void finish();
    return () => {
      // Stopping a recording that never started is an error of its own.
      if (running) view.stopRecording();
    };
  }, [record, ready, onIssue]);
  return (
    <CameraView
      ref={camera}
      facing="back"
      mode="video"
      mute
      videoQuality="720p"
      style={StyleSheet.absoluteFill}
      onCameraReady={() => setReady(true)}
      onMountError={() => onIssue("Kamera başlatılamadı")}
    />
  );
}
