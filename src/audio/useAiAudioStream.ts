import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceStatus = "idle" | "connecting" | "open" | "closed" | "error";

interface Options {
  /** آدرس WebSocket، مثلا wss://example.com/voice */
  url: string;
  /** نرخ نمونه‌برداری PCM16 که سرور می‌فرستد (mono) */
  sampleRate?: number;
}

/**
 * فرض: سرور chunkهای باینری PCM16 little-endian (mono) می‌فرستد.
 * پیام متنی JSON با {"type":"interrupt"} پخش را فوراً قطع می‌کند.
 */
export function useAiAudioStream({ url, sampleRate = 24000 }: Options) {
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [isSpeaking, setIsSpeaking] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const nextTimeRef = useRef(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const leftoverRef = useRef<Uint8Array | null>(null);
  const timeBufRef = useRef(new Uint8Array(512));

  const ensureAudio = useCallback(() => {
    if (!ctxRef.current) {
      const ctx = new AudioContext({ sampleRate });
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.5;
      analyser.connect(ctx.destination);
      ctxRef.current = ctx;
      analyserRef.current = analyser;
    }
    if (ctxRef.current.state === "suspended") void ctxRef.current.resume();
    return { ctx: ctxRef.current, analyser: analyserRef.current! };
  }, [sampleRate]);

  const interrupt = useCallback(() => {
    sourcesRef.current.forEach((s) => {
      s.onended = null;
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    });
    sourcesRef.current.clear();
    leftoverRef.current = null;
    nextTimeRef.current = 0;
    setIsSpeaking(false);
  }, []);

  const playChunk = useCallback(
    (data: ArrayBuffer) => {
      const { ctx, analyser } = ensureAudio();

      // اگر chunk قبلی بایت اضافی داشت، به ابتدای این chunk می‌چسبانیم
      let bytes = new Uint8Array(data);
      if (leftoverRef.current) {
        const merged = new Uint8Array(leftoverRef.current.length + bytes.length);
        merged.set(leftoverRef.current, 0);
        merged.set(bytes, leftoverRef.current.length);
        bytes = merged;
        leftoverRef.current = null;
      }
      const usable = bytes.length - (bytes.length % 2);
      if (usable < bytes.length) leftoverRef.current = bytes.slice(usable);
      if (usable === 0) return;

      const pcm = new Int16Array(bytes.slice(0, usable).buffer);
      const f32 = new Float32Array(pcm.length);
      for (let i = 0; i < pcm.length; i++) f32[i] = pcm[i] / 32768;

      const buffer = ctx.createBuffer(1, f32.length, sampleRate);
      buffer.copyToChannel(f32, 0);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(analyser);

      // زمان‌بندی پشت‌سرهم، با کمی بافر برای جلوگیری از پرش
      const startAt = Math.max(ctx.currentTime + 0.05, nextTimeRef.current);
      src.start(startAt);
      nextTimeRef.current = startAt + buffer.duration;

      sourcesRef.current.add(src);
      setIsSpeaking(true);
      src.onended = () => {
        sourcesRef.current.delete(src);
        if (sourcesRef.current.size === 0) setIsSpeaking(false);
      };
    },
    [ensureAudio, sampleRate],
  );

  /** باید از داخل یک رویداد کاربر (کلیک) صدا زده شود تا AudioContext فعال شود */
  const connect = useCallback(() => {
    if (wsRef.current) return;
    ensureAudio();
    setStatus("connecting");

    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;

    ws.onopen = () => setStatus("open");
    ws.onerror = () => setStatus("error");
    ws.onclose = () => {
      wsRef.current = null;
      setStatus("closed");
    };
    ws.onmessage = (e) => {
      if (e.data instanceof ArrayBuffer) {
        playChunk(e.data);
      } else if (typeof e.data === "string") {
        try {
          const msg = JSON.parse(e.data);
          if (msg.type === "interrupt") interrupt();
        } catch {
          /* پیام متنی نامعتبر نادیده گرفته می‌شود */
        }
      }
    };
  }, [url, ensureAudio, playChunk, interrupt]);

  const disconnect = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    interrupt();
  }, [interrupt]);

  /** سطح صدا بین 0 تا 1 (RMS)؛ داخل requestAnimationFrame / useFrame صدا بزن، نه state */
  const getLevel = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return 0;
    const buf = timeBufRef.current;
    analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / buf.length) * 3.5);
  }, []);

  useEffect(() => {
    return () => {
      wsRef.current?.close();
      void ctxRef.current?.close();
    };
  }, []);

  return { status, isSpeaking, connect, disconnect, interrupt, getLevel };
}
