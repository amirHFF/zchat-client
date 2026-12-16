import { useCallback, useEffect, useRef, useState } from "react";
import { transcribeAudio } from "../restClient/TranscriptionClient";

const waveformBars = 36;

export function useVoiceTranscription(onText: (text: string) => void) {
  const [recording, setRecording] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [duration, setDuration] = useState(0);
  const [waveform, setWaveform] = useState<number[]>(() => Array(waveformBars).fill(0.12));
  const [previewUrl, setPreviewUrl] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const callback = useRef(onText);
  const context = useRef<AudioContext | null>(null);
  const frame = useRef<number | null>(null);
  const timer = useRef<number | null>(null);
  const startedAt = useRef(0);
  const requestId = useRef(0);
  const submitting = useRef(false);
  const previewBlob = useRef<Blob | null>(null);
  const previewUrlRef = useRef("");
  useEffect(() => { callback.current = onText; }, [onText]);

  const releaseCapture = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    context.current?.close().catch(() => undefined);
    context.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    recorder.current = null;
    setRecording(false);
  }, []);

  const discard = useCallback(() => {
    requestId.current += 1;
    if (recorder.current?.state === "recording") recorder.current.onstop = null;
    if (recorder.current?.state === "recording") recorder.current.stop();
    releaseCapture();
    previewBlob.current = null;
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = "";
    setPreviewUrl("");
    setDuration(0);
    setWaveform(Array(waveformBars).fill(0.12));
    setLoading(false);
    setError("");
  }, [releaseCapture]);

  const toggle = useCallback(async () => {
    setError("");
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
      return;
    }
    discard();
    const activeRequest = ++requestId.current;
    try {
      const activeStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (requestId.current !== activeRequest) {
        activeStream.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = activeStream;
      const mediaRecorder = new MediaRecorder(activeStream);
      recorder.current = mediaRecorder;
      chunks.current = [];
      const audioContext = new AudioContext();
      context.current = audioContext;
      void audioContext.resume().catch(() => undefined);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 128;
      audioContext.createMediaStreamSource(activeStream).connect(analyser);
      const samples = new Uint8Array(analyser.frequencyBinCount);
      const updateWaveform = () => {
        analyser.getByteTimeDomainData(samples);
        const values = Array.from({ length: waveformBars }, (_, index) => {
          const sample = samples[Math.floor(index * samples.length / waveformBars)] ?? 128;
          return Math.max(0.12, Math.min(1, Math.abs(sample - 128) / 42));
        });
        setWaveform(values);
        frame.current = requestAnimationFrame(updateWaveform);
      };
      mediaRecorder.ondataavailable = (event) => { if (event.data.size) chunks.current.push(event.data); };
      mediaRecorder.onstop = () => {
        const blob = new Blob(chunks.current, { type: mediaRecorder.mimeType || "audio/webm" });
        setDuration(Math.floor((Date.now() - startedAt.current) / 1000));
        releaseCapture();
        if (requestId.current !== activeRequest || !blob.size) return;
        previewBlob.current = blob;
        previewUrlRef.current = URL.createObjectURL(blob);
        setPreviewUrl(previewUrlRef.current);
      };
      mediaRecorder.start();
      startedAt.current = Date.now();
      setDuration(0);
      setRecording(true);
      frame.current = requestAnimationFrame(updateWaveform);
      timer.current = window.setInterval(() => setDuration(Math.floor((Date.now() - startedAt.current) / 1000)), 250);
    } catch {
      releaseCapture();
      if (requestId.current === activeRequest) setError("Microphone access failed. Check permission and try again.");
    }
  }, [discard, releaseCapture]);

  const confirm = useCallback(async () => {
    const blob = previewBlob.current;
    if (!blob || submitting.current) return;
    submitting.current = true;
    const activeRequest = requestId.current;
    setLoading(true);
    setError("");
    try {
      const text = await transcribeAudio(new File([blob], "recording.webm", { type: blob.type }));
      if (requestId.current !== activeRequest) return;
      callback.current(text);
      discard();
    } catch {
      if (requestId.current === activeRequest) setError("Could not transcribe the recording. Please try again.");
    } finally {
      submitting.current = false;
      if (requestId.current === activeRequest) setLoading(false);
    }
  }, [discard]);

  useEffect(() => () => {
    requestId.current += 1;
    if (recorder.current?.state === "recording") recorder.current.stop();
    releaseCapture();
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
  }, [releaseCapture]);

  return { recording, loading, error, duration, waveform, previewUrl, toggle, confirm, discard, setError };
}
