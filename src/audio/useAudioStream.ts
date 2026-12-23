import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AudioStreamClient,
  type AudioStreamError,
  type AudioStreamStatus,
  type SocketStatus,
} from "./audioStreamClient";

export interface UseAudioStreamOptions {
  url?: string;
  mimeType?: string;
  timesliceMs?: number;
  closeSocketOnStop?: boolean;
  /** Messages sent back by the server (text or binary). */
  onMessage?: (data: unknown) => void;
}

export function useAudioStream(options: UseAudioStreamOptions = {}) {
  const { url, mimeType, timesliceMs, closeSocketOnStop } = options;

  const [status, setStatus] = useState<AudioStreamStatus>("idle");
  const [socketStatus, setSocketStatus] = useState<SocketStatus>("disconnected");
  const [error, setError] = useState<AudioStreamError | null>(null);

  const clientRef = useRef<AudioStreamClient | null>(null);

  // Keep the latest callback without recreating the client.
  const onMessageRef = useRef(options.onMessage);
  useEffect(() => {
    onMessageRef.current = options.onMessage;
  }, [options.onMessage]);

  // Created inside the effect so React StrictMode's mount/unmount/mount cycle
  // always ends with a live client. Cleanup releases mic tracks, recorder and socket.
  useEffect(() => {
    const client = new AudioStreamClient({
      url,
      mimeType,
      timesliceMs,
      closeSocketOnStop,
      onStatusChange: setStatus,
      onSocketStatusChange: setSocketStatus,
      onError: setError,
      onMessage: (data) => onMessageRef.current?.(data),
    });
    clientRef.current = client;

    return () => {
      client.dispose();
      clientRef.current = null;
    };
  }, [url, mimeType, timesliceMs, closeSocketOnStop]);

  const connect = useCallback(async () => {
    await clientRef.current?.connect();
  }, []);

  const start = useCallback(async () => {
    setError(null);
    await clientRef.current?.start();
  }, []);

  const stop = useCallback(async () => {
    await clientRef.current?.stop();
  }, []);

  const disconnect = useCallback(async () => {
    await clientRef.current?.disconnect();
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const isSupported = useMemo(() => AudioStreamClient.isSupported(mimeType), [mimeType]);

  return {
    status,
    socketStatus,
    error,
    isSupported,
    isRecording: status === "recording",
    connect,
    start,
    stop,
    disconnect,
    clearError,
  };
}
