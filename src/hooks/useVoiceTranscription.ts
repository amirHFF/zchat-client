import { useCallback, useEffect, useRef, useState } from "react";
import { transcribeAudio } from "../restClient/TranscriptionClient";

export function useVoiceTranscription(onText: (text: string) => void) {
  const [recording, setRecording] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const callback = useRef(onText);
  callback.current = onText;
  const cleanup = useCallback(() => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    recorder.current = null;
    setRecording(false);
  }, []);
  const toggle = useCallback(async () => {
    setError("");
    if (recorder.current?.state === "recording") { recorder.current.stop(); return; }
    try {
      const activeStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = activeStream;
      const mediaRecorder = new MediaRecorder(activeStream);
      recorder.current = mediaRecorder;
      chunks.current = [];
      mediaRecorder.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
      mediaRecorder.onstop = async () => {
        const blob = new Blob(chunks.current, { type: mediaRecorder.mimeType || "audio/webm" });
        cleanup();
        if (!blob.size) return;
        setLoading(true);
        try {
          const text = await transcribeAudio(new File([blob], "recording.webm", { type: blob.type }));
          callback.current(text);
        } catch { setError("Could not transcribe the recording. Please try again."); }
        finally { setLoading(false); }
      };
      mediaRecorder.start();
      setRecording(true);
    } catch { cleanup(); setError("Microphone access failed. Check permission and try again."); }
  }, [cleanup]);
  useEffect(() => () => { if (recorder.current?.state === "recording") recorder.current.stop(); cleanup(); }, [cleanup]);
  return { recording, loading, error, toggle };
}
