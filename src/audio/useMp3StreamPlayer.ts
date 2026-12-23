/**
 * useMp3StreamPlayer
 *
 * Plays a stream of raw MP3 bytes (as they arrive over a WebSocket) so the user
 * hears the reply *while* it is still being received — not after the server is
 * done sending.
 *
 * Two playback paths:
 *  - Primary: MediaSource Extensions with an "audio/mpeg" SourceBuffer. Chunks
 *    are appended on arrival, so playback starts with the first chunk.
 *    (Chrome, Edge, Safari, recent Firefox.)
 *  - Fallback: browsers without MP3-in-MSE buffer the chunks and play them once
 *    `end()` is called.
 *
 * A MediaElementSource -> AnalyserNode graph is kept so callers can read the
 * live output level (drives the vibrating orb).
 */

import { useEffect, useState } from "react";

/** Level smoothing for the orb (kept in sync with the previous PCM pipeline). */
const LEVEL_GAIN = 3.5;

export interface Mp3StreamPlayer {
  /** Create/resume the audio graph. Call from inside a user gesture. */
  unlock: () => void;
  /** Append the next slice of MP3 bytes (dropped when disposed). */
  push: (bytes: ArrayBuffer) => void;
  /** The server finished the current utterance; flush/close the stream. */
  end: () => void;
  /** Stop playback immediately and drop buffered audio. */
  interrupt: () => void;
  /** Output level in 0..1; 0 while silent, so visuals only rotate. */
  getLevel: () => number;
  /** Release every browser resource. */
  dispose: () => void;
  /** True when MP3-in-MSE is unavailable and playback waits for `end()`. */
  readonly usesBufferedFallback: boolean;
}

function supportsMp3InMse(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.MediaSource !== "undefined" &&
    window.MediaSource.isTypeSupported("audio/mpeg")
  );
}

export function createMp3StreamPlayer(
  onPlayingChange: (playing: boolean) => void,
): Mp3StreamPlayer {
  const mseSupported = supportsMp3InMse();
  let forceFallback = !mseSupported;

  let disposed = false;
  let playing = false;

  let ctx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let audio: HTMLAudioElement | null = null;

  let mediaSource: MediaSource | null = null;
  let sourceBuffer: SourceBuffer | null = null;
  let objectUrl: string | null = null;

  /** MP3 bytes waiting to be appended to the SourceBuffer. */
  const queue: ArrayBuffer[] = [];
  /** Bytes of the *next* utterance, held until the current one finishes. */
  const pendingNext: ArrayBuffer[] = [];
  /** Chunks kept for the buffered fallback path. */
  const fallbackChunks: Uint8Array<ArrayBuffer>[] = [];

  let streamLive = false;
  let endRequested = false;

  const timeBuf = new Uint8Array(512);

  function setPlaying(next: boolean): void {
    if (playing === next) return;
    playing = next;
    onPlayingChange(next);
  }

  function ensureGraph(): void {
    if (disposed) return;
    if (!ctx) {
      ctx = new AudioContext();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.5;
      analyser.connect(ctx.destination);

      audio = new Audio();
      audio.preload = "auto";
      // Route the element through the graph so the analyser sees every sample.
      const elementSource = ctx.createMediaElementSource(audio);
      elementSource.connect(analyser);
      audio.addEventListener("ended", handleEnded);
      audio.addEventListener("error", () => setPlaying(false));
    }
    if (ctx.state === "suspended") void ctx.resume();
  }

  function releaseStream(): void {
    if (mediaSource && mediaSource.readyState === "open") {
      try {
        mediaSource.endOfStream();
      } catch {
        /* already closed */
      }
    }
    mediaSource = null;
    sourceBuffer = null;
    streamLive = false;
    // NB: `endRequested` is intentionally left alone — it may already belong to
    // the *next* utterance, which is queued in `pendingNext`.
  }

  /** True while the element still has audio to drain (previous utterance). */
  function isDraining(): boolean {
    return audio !== null && !audio.paused && !audio.ended;
  }

  function handleEnded(): void {
    releaseStream();
    if (pendingNext.length > 0) {
      // A follow-up utterance arrived while the previous one was still playing.
      startStream();
      queue.push(...pendingNext);
      pendingNext.length = 0;
      flush();
      return;
    }
    setPlaying(false);
  }

  function startStream(): void {
    ensureGraph();
    if (!audio) return;

    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }

    const ms = new MediaSource();
    mediaSource = ms;
    sourceBuffer = null;
    streamLive = true;
    // `endRequested` is preserved: a queued utterance may already have sent its
    // "<END>" before it became live.

    ms.addEventListener(
      "sourceopen",
      () => {
        if (mediaSource !== ms) return;
        try {
          const sb = ms.addSourceBuffer("audio/mpeg");
          // Raw MP3 carries no timestamps: append as a continuous sequence.
          sb.mode = "sequence";
          sb.addEventListener("updateend", flush);
          sourceBuffer = sb;
          flush();
        } catch {
          // Refused at runtime -> degrade to buffered playback.
          forceFallback = true;
          drainQueueToFallback();
          releaseStream();
        }
      },
      { once: true },
    );

    objectUrl = URL.createObjectURL(ms);
    audio.src = objectUrl;
    void ctx?.resume();
  }

  function drainQueueToFallback(): void {
    while (queue.length > 0) {
      const next = queue.shift();
      if (next) fallbackChunks.push(new Uint8Array(next));
    }
  }

  /**
   * Close the stream once everything for the current utterance has been
   * appended. Safe to call while the utterance is still queued behind another
   * one: `endRequested` stays set until it becomes live and drains.
   */
  function finishIfComplete(): void {
    // Wait for the SourceBuffer to exist too: deferring here means the
    // sourceopen handler will close the stream once it is ready.
    if (!endRequested || !streamLive || !sourceBuffer) return;
    if (sourceBuffer.updating || queue.length > 0) return;
    endRequested = false;
    if (mediaSource && mediaSource.readyState === "open") {
      try {
        mediaSource.endOfStream();
      } catch {
        /* already closed */
      }
    }
    // The stream is closed: the next chunk belongs to a fresh utterance.
    streamLive = false;
    sourceBuffer = null;
  }

  function flush(): void {
    if (!audio || disposed) return;
    const sb = sourceBuffer;
    if (!sb || sb.updating) return;

    if (queue.length === 0) {
      finishIfComplete();
      return;
    }

    const data = queue.shift();
    if (!data) return;
    try {
      sb.appendBuffer(data);
    } catch {
      queue.unshift(data);
      return;
    }
    if (audio.paused) void audio.play().catch(() => undefined);
    setPlaying(true);
  }

  function playFallback(): void {
    ensureGraph();
    if (!audio || fallbackChunks.length === 0) return;

    const blob = new Blob(fallbackChunks, { type: "audio/mpeg" });
    fallbackChunks.length = 0;
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
    objectUrl = URL.createObjectURL(blob);
    audio.src = objectUrl;
    void audio
      .play()
      .then(() => setPlaying(true))
      .catch(() => setPlaying(false));
  }

  return {
    usesBufferedFallback: !mseSupported,

    unlock() {
      ensureGraph();
    },

    push(bytes) {
      if (disposed) return;
      ensureGraph();
      if (forceFallback) {
        fallbackChunks.push(new Uint8Array(bytes));
        return;
      }
      if (!streamLive) {
        // Chunks of a new utterance that arrive before the previous one drained
        // are queued so we never append to a closed SourceBuffer (and never cut
        // the previous reply off mid-playback).
        if (isDraining()) {
          pendingNext.push(bytes);
          return;
        }
        startStream();
      }
      queue.push(bytes);
      flush();
    },

    end() {
      if (disposed) return;
      if (forceFallback) {
        playFallback();
        return;
      }
      // Covers the case where the utterance is still queued behind a draining
      // one: the flag is honoured as soon as that utterance goes live.
      if (!streamLive && pendingNext.length === 0) return;
      endRequested = true;
      finishIfComplete();
    },

    interrupt() {
      queue.length = 0;
      pendingNext.length = 0;
      fallbackChunks.length = 0;
      endRequested = false;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        try {
          audio.load();
        } catch {
          /* ignore */
        }
      }
      releaseStream();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
      setPlaying(false);
    },

    getLevel() {
      if (!analyser) return 0;
      analyser.getByteTimeDomainData(timeBuf);
      let sum = 0;
      for (let i = 0; i < timeBuf.length; i += 1) {
        const value = (timeBuf[i] - 128) / 128;
        sum += value * value;
      }
      return Math.min(1, Math.sqrt(sum / timeBuf.length) * LEVEL_GAIN);
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      queue.length = 0;
      pendingNext.length = 0;
      fallbackChunks.length = 0;
      if (audio) {
        audio.removeEventListener("ended", handleEnded);
        audio.pause();
        audio.removeAttribute("src");
      }
      releaseStream();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
      void ctx?.close();
      ctx = null;
      analyser = null;
      audio = null;
      playing = false;
    },
  };
}

/** React wrapper: one player instance per component, disposed on unmount. */
export function useMp3StreamPlayer(): {
  isPlaying: boolean;
  player: Mp3StreamPlayer;
} {
  const [isPlaying, setIsPlaying] = useState(false);
  // Created once (lazy initialiser) so it survives re-renders; disposed on unmount.
  const [player] = useState(() => createMp3StreamPlayer(setIsPlaying));

  useEffect(() => {
    return () => {
      player.dispose();
    };
  }, [player]);

  return { isPlaying, player };
}
