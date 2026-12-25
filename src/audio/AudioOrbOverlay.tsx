import React, { useCallback, useEffect, useRef, useState } from "react";
import CloseIcon from "@mui/icons-material/Close";
import keycloak from "../auth/Keycloak";
import AudioOrb from "./AudioOrb";
import { DEFAULT_WS_URL } from "./audioStreamClient";
import { useAudioStream } from "./useAudioStream";
import { useMp3StreamPlayer } from "./useMp3StreamPlayer";
import { useT } from "../i18n/useT";

/**
 * Socket URL with the current Keycloak access token attached (`?access-token=`)
 * — browsers cannot set an `Authorization` header on a WebSocket. Resolved at
 * connect time, so a token refreshed since mount is picked up.
 */
function withAccessToken(baseUrl?: string): string {
  const base = baseUrl ?? DEFAULT_WS_URL;
  try {
    const url = new URL(base);
    if (keycloak.token) url.searchParams.set("access-token", keycloak.token);
    return url.toString();
  } catch {
    return base;
  }
}

/** The orb must be held this long before "<START>" is sent. */
const HOLD_TO_START_MS = 1000;

interface AudioOrbOverlayProps {
  title: string;
  hint: string;
  closeLabel: string;
  onClose: () => void;
  /** Optional override for the audio WebSocket URL (defaults to the client's). */
  wsUrl?: string;
  /** Conversation the utterance belongs to; sent to the server as `START:<id>`. */
  conversationId?: string;
}

/**
 * Full-screen voice assistant.
 *
 * Flow:
 * 1. Opens the WebSocket as soon as the overlay mounts.
 * 2. Holding the orb for 1.5s sends "<START>"; the mic opens on "<STARTED>"
 *    and audio streams while the finger stays down. Releasing sends "<STOP>".
 * 3. Server MP3 audio is played *as it arrives* (MediaSource) and analysed; its
 *    level drives the orb so it vibrates with the incoming sound.
 * 4. While the server is silent the level is 0, so the orb only rotates.
 * 5. The back button / Escape disconnects the socket and closes the overlay.
 */
export default function AudioOrbOverlay({
  title,
  hint,
  closeLabel,
  onClose,
  wsUrl,
  conversationId,
}: AudioOrbOverlayProps) {
  const t = useT();
  const [holding, setHolding] = useState(false);
  const pressedRef = useRef(false);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Named (not inline) + memoised: the hook recreates the client if it changes.
  const resolveUrl = useCallback(() => withAccessToken(wsUrl), [wsUrl]);

  // ── Streaming playback of the server's MP3 reply ────────────────────────
  const { isPlaying, player } = useMp3StreamPlayer();
  const { getLevel } = player;

  const handleMessage = useCallback(
    (data: unknown) => {
      if (data instanceof ArrayBuffer) {
        player.push(data);
      } else if (data instanceof Blob) {
        void data
          .arrayBuffer()
          .then((buffer) => player.push(buffer))
          .catch(() => undefined);
      } else if (typeof data === "string") {
        const text = data.trim();
        if (text === "<END>" || text === "<DONE>") {
          player.end();
          return;
        }
        try {
          const message = JSON.parse(text) as { type?: string };
          if (message?.type === "interrupt" || message?.type === "INTERRUPT") {
            player.interrupt();
          } else if (message?.type === "end" || message?.type === "done") {
            player.end();
          }
        } catch {
          /* ignore non-JSON text frames */
        }
      }
    },
    [player],
  );

  // ── Socket + microphone streaming ──────────────────────────────────────
  const {
    status,
    socketStatus,
    error,
    isSupported,
    isRecording,
    connect,
    start,
    stop,
    disconnect,
  } = useAudioStream({ onMessage: handleMessage, resolveUrl });

  // 1. Connect to the WebSocket as soon as the overlay opens.
  useEffect(() => {
    if (!isSupported) return;
    void connect();
  }, [connect, isSupported]);

  // 2. Hold the orb for 1.5s to send "<START>"; the mic opens on "<STARTED>".
  //    Keeping the finger down streams audio; releasing sends "<STOP>".
  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const beginHold = useCallback(() => {
    if (!isSupported || pressedRef.current) return;
    // Unlock the audio graph inside the user gesture so the reply can play later.
    player.unlock();
    pressedRef.current = true;
    setHolding(true);
    clearHoldTimer();
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      if (!pressedRef.current) return;
      void start(conversationId);
    }, HOLD_TO_START_MS);
  }, [clearHoldTimer, conversationId, isSupported, player, start]);

  const endHold = useCallback(() => {
    if (!pressedRef.current) return;
    pressedRef.current = false;
    clearHoldTimer();
    setHolding(false);
    // Only tell the server to stop if a session was actually requested/started.
    if (
      status === "connecting" ||
      status === "requesting" ||
      status === "recording" ||
      status === "stopping"
    ) {
      void stop();
    }
  }, [clearHoldTimer, status, stop]);

  // 5. Back / close tears the socket (and any mic capture) down first.
  const handleClose = useCallback(() => {
    pressedRef.current = false;
    clearHoldTimer();
    setHolding(false);
    void disconnect();
    onClose();
  }, [clearHoldTimer, disconnect, onClose]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleClose]);

  // Release the hold timer on unmount (socket/mic: useAudioStream; audio: player).
  useEffect(() => {
    return () => {
      pressedRef.current = false;
      if (holdTimerRef.current !== null) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
    };
  }, []);

  // ── Status line ────────────────────────────────────────────────────────
  let statusText = hint;
  if (!isSupported) {
    statusText = t("chat.voice.orb.unsupported");
  } else if (error) {
    statusText = t("chat.voice.orb.error");
  } else if (status === "connecting" || socketStatus === "connecting") {
    statusText = t("chat.voice.orb.connecting");
  } else if (status === "requesting") {
    statusText = t("chat.voice.orb.starting");
  } else if (isRecording || status === "stopping") {
    statusText = t("chat.voice.orb.recording");
  } else if (holding) {
    statusText = t("chat.voice.orb.hold");
  } else if (isPlaying) {
    statusText = t("chat.voice.orb.playing");
  }

  return (
    <div
      className="voice-orb-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        className="voice-orb-overlay__close"
        aria-label={closeLabel}
        title={closeLabel}
        onClick={handleClose}
      >
        <CloseIcon fontSize="small" />
      </button>
      <div className="voice-orb-overlay__stage">
        <button
          type="button"
          className={[
            "voice-orb-overlay__orb",
            holding && "voice-orb-overlay__orb--holding",
            isRecording && "voice-orb-overlay__orb--recording",
          ]
            .filter(Boolean)
            .join(" ")}
          onPointerDown={(event) => {
            if (event.pointerType === "mouse" && event.button !== 0) return;
            event.preventDefault();
            try {
              event.currentTarget.setPointerCapture(event.pointerId);
            } catch {
              /* capture is best-effort (synthetic or already-released pointers) */
            }
            beginHold();
          }}
          onPointerUp={endHold}
          onPointerCancel={endHold}
          onLostPointerCapture={endHold}
          onKeyDown={(event) => {
            if (event.key !== " " && event.key !== "Enter") return;
            event.preventDefault();
            if (!event.repeat) beginHold();
          }}
          onKeyUp={(event) => {
            if (event.key !== " " && event.key !== "Enter") return;
            event.preventDefault();
            endHold();
          }}
          onContextMenu={(event) => event.preventDefault()}
          aria-pressed={isRecording}
          aria-label={isRecording ? t("chat.voice.orb.recording") : hint}
          disabled={!isSupported}
        >
          <AudioOrb getLevel={getLevel} size="min(70vw, 420px)" />
        </button>
      </div>
      <div className="voice-orb-overlay__caption">
        <strong>{title}</strong>
        <span>{statusText}</span>
      </div>
    </div>
  );
}
