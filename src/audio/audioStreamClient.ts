/**
 * AudioStreamClient
 *
 * Captures the microphone with getUserMedia, records it with MediaRecorder
 * (audio/webm;codecs=opus) and streams the raw Blob chunks to a WebSocket.
 * No PCM / Base64 / WAV conversion happens anywhere.
 *
 * Protocol (text control frames are plain strings):
 *   1. text   "START:<conversationId>" – client asks the server to open a
 *      capture session bound to that conversation (a bare "START" also works)
 *   2. text   "STARTED" – server acknowledges; client now opens the mic and
 *      binary one Blob per MediaRecorder chunk (~250 ms each), in order
 *   3. text   "STOP"    – sent after the final dataavailable event
 *
 * The WebSocket stays open across sessions; one connection can run many
 * START/STOP cycles until `disconnect()`/`dispose()` is called.
 *
 * Framework-agnostic on purpose: use it directly or through `useAudioStream`.
 */

/** Port the local audio-streaming service listens on during development. */
const DEV_AUDIO_WS_PORT = 8091;

/**
 * Where the audio socket lives. Overridable per environment with
 * `VITE_AUDIO_WS_URL`; otherwise it points at the host the page was served
 * from, so a phone on the LAN reaches the dev machine's service instead of
 * itself. The scheme follows the page (https → wss) to avoid mixed content.
 */
export const DEFAULT_WS_URL =
  import.meta.env.VITE_AUDIO_WS_URL ??
  `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.hostname}:${DEV_AUDIO_WS_PORT}/ws/audio`;
export const DEFAULT_MIME_TYPE = "audio/webm;codecs=opus";
export const DEFAULT_TIMESLICE_MS = 250;

/** Control frames exchanged with the server (plain text, no JSON). */
export const START_COMMAND = "START";
export const STOP_COMMAND = "STOP";
export const STARTED_COMMAND = "STARTED";

/** How long to wait for "STARTED" before giving up on a session. */
const START_ACK_TIMEOUT_MS = 10000;

export type AudioStreamStatus =
  | "idle"
  | "connecting"
  | "requesting"
  | "recording"
  | "stopping";
export type SocketStatus = "disconnected" | "connecting" | "connected";

export type AudioStreamErrorCode =
  | "UNSUPPORTED_FORMAT"
  | "MIC_PERMISSION_DENIED"
  | "MIC_UNAVAILABLE"
  | "SOCKET_ERROR"
  | "SOCKET_CLOSED"
  | "START_TIMEOUT"
  | "RECORDER_ERROR";

export class AudioStreamError extends Error {
  readonly code: AudioStreamErrorCode;
  readonly originalError?: unknown;

  constructor(code: AudioStreamErrorCode, message: string, originalError?: unknown) {
    super(message);
    this.name = "AudioStreamError";
    this.code = code;
    this.originalError = originalError;
  }
}

export interface AudioStreamClientOptions {
  url?: string;
  /**
   * Resolved at every connect instead of `url`, so a fresh access token can be
   * attached to the handshake (JWTs expire; a static URL would keep a stale
   * one after a reconnect). Takes precedence over `url`.
   */
  resolveUrl?: () => string;
  mimeType?: string;
  timesliceMs?: number;
  /** Close the WebSocket when recording stops. Default: false (socket is reused). */
  closeSocketOnStop?: boolean;
  onStatusChange?: (status: AudioStreamStatus) => void;
  onSocketStatusChange?: (status: SocketStatus) => void;
  onError?: (error: AudioStreamError) => void;
  /** Any message coming back from the server (text or binary). */
  onMessage?: (data: unknown) => void;
}

/** Drops the query string (where the access token lives) from user-facing text. */
function redactUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return url.replace(/\?.*$/, "");
  }
}

function mapMicrophoneError(error: unknown): AudioStreamError {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return new AudioStreamError(
      "MIC_PERMISSION_DENIED",
      "Microphone permission was denied.",
      error,
    );
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return new AudioStreamError("MIC_UNAVAILABLE", "No microphone was found.", error);
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return new AudioStreamError(
      "MIC_UNAVAILABLE",
      "The microphone is in use by another application or cannot be read.",
      error,
    );
  }
  return new AudioStreamError("MIC_UNAVAILABLE", "Could not access the microphone.", error);
}

export class AudioStreamClient {
  private readonly url: string;
  private readonly resolveUrl?: () => string;
  private readonly mimeType: string;
  private readonly timesliceMs: number;

  private status: AudioStreamStatus = "idle";
  private socketStatus: SocketStatus = "disconnected";

  private ws: WebSocket | null = null;
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;

  /** true between sending START and sending STOP */
  private sessionOpen = false;
  /** bumped on every abort/fail/dispose so stale async continuations can bail out */
  private attempt = 0;
  private disposed = false;
  private stopResolvers: Array<() => void> = [];
  private ackTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly options: AudioStreamClientOptions;

  constructor(options: AudioStreamClientOptions = {}) {
    this.options = options;
    this.url = options.url ?? DEFAULT_WS_URL;
    this.resolveUrl = options.resolveUrl;
    this.mimeType = options.mimeType ?? DEFAULT_MIME_TYPE;
    this.timesliceMs = options.timesliceMs ?? DEFAULT_TIMESLICE_MS;
  }

  static isSupported(mimeType: string = DEFAULT_MIME_TYPE): boolean {
    return (
      typeof window !== "undefined" &&
      typeof MediaRecorder !== "undefined" &&
      typeof navigator !== "undefined" &&
      !!navigator.mediaDevices?.getUserMedia &&
      MediaRecorder.isTypeSupported(mimeType)
    );
  }

  // ───────────────────────── public API ─────────────────────────

  /**
   * Opens the WebSocket without touching the microphone. Safe to call
   * repeatedly; resolves once the socket is connected.
   */
  async connect(): Promise<void> {
    if (this.disposed) return;
    try {
      await this.ensureSocket();
    } catch (error) {
      this.emitError(
        error instanceof AudioStreamError
          ? error
          : new AudioStreamError("SOCKET_ERROR", "Failed to connect.", error),
      );
    }
  }

  /**
   * Opens a streaming session: sends "START:<conversationId>" and waits for the
   * server's "STARTED" acknowledgement. The microphone is only opened after the
   * server accepts, so no audio is captured before that.
   *
   * @param conversationId conversation the utterance belongs to; the server
   * binds it to this connection and uses it for the AI call. Omitted → a bare
   * "START" and the server's per-connection fallback.
   */
  async start(conversationId?: string): Promise<void> {
    if (this.disposed || this.status !== "idle") return;

    const attempt = ++this.attempt;
    this.setStatus("connecting");

    try {
      if (!AudioStreamClient.isSupported(this.mimeType)) {
        throw new AudioStreamError(
          "UNSUPPORTED_FORMAT",
          `This browser cannot record "${this.mimeType}".`,
        );
      }

      const ws = await this.ensureSocket();
      if (attempt !== this.attempt) return; // aborted while connecting
      if (ws.readyState !== WebSocket.OPEN) {
        throw new AudioStreamError("SOCKET_ERROR", `Cannot connect to ${redactUrl(this.url)}.`);
      }

      ws.send(conversationId ? `${START_COMMAND}:${conversationId}` : START_COMMAND);
      this.sessionOpen = true;
      this.setStatus("requesting");
      this.startAckTimer(attempt);
    } catch (error) {
      if (attempt !== this.attempt) return;
      this.fail(
        error instanceof AudioStreamError
          ? error
          : new AudioStreamError("RECORDER_ERROR", "Failed to start recording.", error),
      );
    }
  }

  /**
   * Stops recording. Resolves after the final chunk has been sent and the
   * STOP message has gone out.
   */
  stop(): Promise<void> {
    switch (this.status) {
      case "connecting":
        this.abort();
        return Promise.resolve();

      case "requesting":
        // "START" went out but capture has not begun; tell the server and cancel.
        this.sendStopIfSessionOpen();
        this.abort();
        return Promise.resolve();

      case "recording": {
        const recorder = this.recorder;
        if (!recorder) {
          this.abort();
          return Promise.resolve();
        }
        const done = new Promise<void>((resolve) => this.stopResolvers.push(resolve));
        this.setStatus("stopping");
        try {
          // Fires the final `dataavailable`, then `stop` (where STOP is sent).
          recorder.stop();
        } catch (error) {
          this.fail(new AudioStreamError("RECORDER_ERROR", "Failed to stop recording.", error));
        }
        return done;
      }

      case "stopping":
        return new Promise<void>((resolve) => this.stopResolvers.push(resolve));

      default:
        return Promise.resolve();
    }
  }

  /** Stops any active recording gracefully, then closes the WebSocket. */
  async disconnect(): Promise<void> {
    await this.stop();
    this.closeSocket();
  }

  /** Synchronous teardown for component unmount. The instance is unusable afterwards. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; // silences callbacks
    this.clearAckTimer();
    this.attempt++;
    this.sendStopIfSessionOpen(); // best effort; the final chunk can't be awaited here
    this.releaseRecording();
    this.closeSocket();
    this.resolveStopWaiters();
  }

  // ───────────────────────── internals ─────────────────────────

  private async openMicrophone(): Promise<MediaStream> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new AudioStreamError(
        "MIC_UNAVAILABLE",
        "Microphone access is not available (requires HTTPS or localhost).",
      );
    }
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      throw mapMicrophoneError(error);
    }
  }

  private ensureSocket(): Promise<WebSocket> {
    if (this.ws?.readyState === WebSocket.OPEN) return Promise.resolve(this.ws);

    const url = this.resolveUrl?.() ?? this.url;
    const displayUrl = redactUrl(url);

    return new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(url);
      // Deliver binary frames (server audio) as ArrayBuffer so chunks keep order.
      ws.binaryType = "arraybuffer";
      let opened = false;
      this.ws = ws;
      this.setSocketStatus("connecting");

      ws.onopen = () => {
        opened = true;
        this.setSocketStatus("connected");
        resolve(ws);
      };

      ws.onmessage = (event) => {
        if (typeof event.data === "string") {
          const text = event.data.trim();
          if (text === STARTED_COMMAND) {
            this.handleStarted();
            return;
          }
          if (text === START_COMMAND || text === STOP_COMMAND) return;
        }
        this.options.onMessage?.(event.data);
      };

      ws.onerror = () => {
        // A `close` event always follows; only the pre-open failure matters here.
        if (!opened) {
          reject(new AudioStreamError("SOCKET_ERROR", `Cannot connect to ${displayUrl}.`));
        }
      };

      ws.onclose = () => {
        if (!opened) {
          reject(new AudioStreamError("SOCKET_ERROR", `Cannot connect to ${displayUrl}.`));
        }
        if (this.ws !== ws) return; // an old / intentionally closed socket
        this.ws = null;
        this.setSocketStatus("disconnected");
        if (
          this.status === "requesting" ||
          this.status === "recording" ||
          this.status === "stopping"
        ) {
          this.fail(
            new AudioStreamError("SOCKET_CLOSED", "The WebSocket connection was closed."),
          );
        }
      };
    });
  }

  /** Server answered "STARTED": open the mic and begin streaming. */
  private handleStarted(): void {
    if (this.status !== "requesting") return;
    this.clearAckTimer();
    void this.beginCapture(this.attempt);
  }

  private async beginCapture(attempt: number): Promise<void> {
    try {
      const stream = await this.openMicrophone();
      if (attempt !== this.attempt || this.status !== "requesting") {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;

      const ws = this.ws;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        throw new AudioStreamError("SOCKET_CLOSED", "The WebSocket connection was closed.");
      }
      this.beginRecording(ws, stream);
    } catch (error) {
      if (attempt !== this.attempt) return;
      this.fail(
        error instanceof AudioStreamError
          ? error
          : new AudioStreamError("RECORDER_ERROR", "Failed to start recording.", error),
      );
    }
  }

  private beginRecording(ws: WebSocket, stream: MediaStream): void {
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType: this.mimeType });
    } catch (error) {
      throw new AudioStreamError(
        "RECORDER_ERROR",
        "Could not create the MediaRecorder.",
        error,
      );
    }

    recorder.ondataavailable = (event) => {
      if (event.data.size === 0) return; // skip empty blobs
      if (ws.readyState !== WebSocket.OPEN) return; // `close` handler reports it
      // Send the Blob itself (not an async arrayBuffer()) so ordering is preserved.
      ws.send(event.data);
    };

    recorder.onerror = (event) => {
      const inner = (event as Event & { error?: unknown }).error;
      this.fail(new AudioStreamError("RECORDER_ERROR", "The recorder failed.", inner));
    };

    // `stop` is dispatched after the final `dataavailable`, so every chunk is already sent.
    recorder.onstop = () => this.finishRecording();

    try {
      recorder.start(this.timesliceMs);
    } catch (error) {
      throw new AudioStreamError("RECORDER_ERROR", "Could not start the recorder.", error);
    }

    this.recorder = recorder;
    this.setStatus("recording");
  }

  /** Normal end of a recording (or the stream ending by itself, e.g. mic unplugged). */
  private finishRecording(): void {
    const unexpected = this.status === "recording";

    this.sendStopIfSessionOpen();
    this.releaseRecording();
    this.setStatus("idle");
    this.resolveStopWaiters();
    if (this.options.closeSocketOnStop) this.closeSocket();

    if (unexpected) {
      this.emitError(
        new AudioStreamError(
          "RECORDER_ERROR",
          "Recording ended unexpectedly (was the microphone disconnected?).",
        ),
      );
    }
  }

  /** Cancel an attempt that is still connecting. */
  private abort(): void {
    this.clearAckTimer();
    this.attempt++;
    this.releaseRecording();
    this.setStatus("idle");
    this.resolveStopWaiters();
  }

  private fail(error: AudioStreamError): void {
    this.clearAckTimer();
    this.attempt++;
    this.sendStopIfSessionOpen();
    this.releaseRecording();
    this.setStatus("idle");
    this.resolveStopWaiters();
    this.emitError(error);
  }

  private sendStopIfSessionOpen(): void {
    if (!this.sessionOpen) return;
    this.sessionOpen = false;
    this.sendCommand(this.ws, STOP_COMMAND);
  }

  private sendCommand(ws: WebSocket | null, command: string): void {
    if (ws?.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(command);
    } catch {
      /* socket died between the check and the send */
    }
  }

  private startAckTimer(attempt: number): void {
    this.clearAckTimer();
    this.ackTimer = setTimeout(() => {
      this.ackTimer = null;
      if (attempt !== this.attempt || this.status !== "requesting") return;
      this.fail(
        new AudioStreamError("START_TIMEOUT", "The server did not acknowledge the session."),
      );
    }, START_ACK_TIMEOUT_MS);
  }

  private clearAckTimer(): void {
    if (this.ackTimer !== null) {
      clearTimeout(this.ackTimer);
      this.ackTimer = null;
    }
  }

  /** Detach the recorder and release the microphone. */
  private releaseRecording(): void {
    const recorder = this.recorder;
    this.recorder = null;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onerror = null;
      recorder.onstop = null;
      if (recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          /* already inactive */
        }
      }
    }
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }

  private closeSocket(): void {
    const ws = this.ws;
    this.ws = null;
    this.setSocketStatus("disconnected");
    if (ws && ws.readyState !== WebSocket.CLOSED && ws.readyState !== WebSocket.CLOSING) {
      ws.close(1000, "client closing");
    }
  }

  private resolveStopWaiters(): void {
    const waiters = this.stopResolvers;
    this.stopResolvers = [];
    waiters.forEach((resolve) => resolve());
  }

  private setStatus(status: AudioStreamStatus): void {
    if (this.status === status) return;
    this.status = status;
    if (!this.disposed) this.options.onStatusChange?.(status);
  }

  private setSocketStatus(status: SocketStatus): void {
    if (this.socketStatus === status) return;
    this.socketStatus = status;
    if (!this.disposed) this.options.onSocketStatusChange?.(status);
  }

  private emitError(error: AudioStreamError): void {
    if (!this.disposed) this.options.onError?.(error);
  }
}
