import React from "react";
import AudioOrb from "./AudioOrb";
import { useAiAudioStream } from "./useAiAudioStream";

export default function VoiceAssistant() {
  const { status, isSpeaking, connect, disconnect, getLevel } = useAiAudioStream({
    url: "wss://your-server.example.com/voice",
    sampleRate: 24000, // باید با خروجی سرور یکی باشد
  });

  const connected = status === "open";

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background: "#05060d",
        color: "#cfd6ff",
        gap: 16,
      }}
    >
      <AudioOrb getLevel={getLevel} size={420} />
      <p style={{ margin: 0, opacity: 0.7 }}>
        {connected ? (isSpeaking ? "در حال صحبت…" : "آماده") : "متصل نیست"}
      </p>
      <button onClick={connected ? disconnect : connect}>
        {connected ? "قطع اتصال" : "شروع"}
      </button>
    </div>
  );
}
