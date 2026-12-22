import React, { useCallback, useEffect } from "react";
import CloseIcon from "@mui/icons-material/Close";
import AudioOrb from "./AudioOrb";

interface AudioOrbOverlayProps {
  title: string;
  hint: string;
  closeLabel: string;
  onClose: () => void;
}

/**
 * Full-screen preview of {@link AudioOrb}.
 *
 * It is intentionally self-contained: no microphone access and no websocket
 * connection, so only the orb's idle animation is rendered. The `getLevel`
 * callback feeds a gentle synthetic pulse purely for the visuals; it can later
 * be swapped for a real audio-stream analyser.
 */
export default function AudioOrbOverlay({
  title,
  hint,
  closeLabel,
  onClose,
}: AudioOrbOverlayProps) {
  const getLevel = useCallback(() => {
    const t = performance.now() / 1000;
    const level =
      0.3 + 0.16 * Math.sin(t * 1.5) + 0.07 * Math.sin(t * 3.9 + 1.2);
    return Math.max(0, Math.min(1, level));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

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
        onClick={onClose}
      >
        <CloseIcon fontSize="small" />
      </button>
      <div className="voice-orb-overlay__stage">
        <AudioOrb getLevel={getLevel} size="min(70vw, 420px)" />
      </div>
      <div className="voice-orb-overlay__caption">
        <strong>{title}</strong>
        <span>{hint}</span>
      </div>
    </div>
  );
}
