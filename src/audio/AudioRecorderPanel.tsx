import React from "react";
import { useAudioStream } from "./useAudioStream";

export default function AudioRecorderPanel() {
  const {
    status,
    socketStatus,
    error,
    isSupported,
    isRecording,
    start,
    stop,
    disconnect,
  } = useAudioStream({
    // url: "ws://localhost:8091/ws/audio", // default
    onMessage: (data) => console.log("server message:", data),
  });

  if (!isSupported) {
    return <p>This browser cannot record audio/webm;codecs=opus.</p>;
  }

  const busy = status === "connecting" || status === "stopping";

  return (
    <div style={{ display: "grid", gap: 8, maxWidth: 320 }}>
      <div>
        Recorder: {status} · Socket: {socketStatus}
      </div>

      <button onClick={() => void (isRecording ? stop() : start())} disabled={busy}>
        {isRecording ? "Stop recording" : "Start recording"}
      </button>

      <button
        onClick={disconnect}
        disabled={socketStatus === "disconnected" || busy}
      >
        Disconnect
      </button>

      {error && (
        <p role="alert" style={{ color: "crimson", margin: 0 }}>
          {error.message}
        </p>
      )}
    </div>
  );
}
