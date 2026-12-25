import "./ChatPanel.css";
import { useT } from "../i18n/useT";
import {
  ChatContainer,
  ConversationHeader,
  Message,
  MessageInput,
  MessageList,
  TypingIndicator,
} from "@chatscope/chat-ui-kit-react";
import {
  OcrRequestError,
  uploadImageForOcr,
  type OcrErrorCode,
} from "../restClient/OcrClient";
import MathInput from "./MathInput";
import UserAvatar from "./UserAvatar";
import Menu from "@mui/material/Menu";
import MathMessage from "./MathMessage";
import Dialog from "@mui/material/Dialog";
import MenuItem from "@mui/material/MenuItem";
import MessageActions from "./MessageActions";
import MarkdownMessage from "./MarkdownMessage";
import CheckIcon from "@mui/icons-material/Check";
import SendRoundedIcon from "@mui/icons-material/SendRounded";
import DialogTitle from "@mui/material/DialogTitle";
import { useChatStore } from "../chatStore/ChatStore";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import MenuBookIcon from "@mui/icons-material/MenuBook";
import useMediaQuery from "@mui/material/useMediaQuery";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import type { MessageKey } from "../i18n/translations";
import { SimorghLoader } from "./loading/SimorghLoader.tsx";
import AttachFileIcon from "@mui/icons-material/AttachFile";
// import { SimorghIcon } from "../assets/icon/SimorghIcon";
import { useLocation, useNavigate } from "react-router-dom";
import { formatMessageTime } from "../utils/formatTimestamp";
import { isBotConversation } from "../utils/botConversation";
import { ChatServiceFacade } from "../xmpp/ChatServiceFacade";
import CircularProgress from "@mui/material/CircularProgress";
import React, { useEffect, useRef, useState, useMemo } from "react";
import { leaveMobileChatHistory } from "../utils/mobileChatHistory";
import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import MicIcon from "@mui/icons-material/Mic";
import StopIcon from "@mui/icons-material/Stop";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import PauseIcon from "@mui/icons-material/Pause";
import CloseIcon from "@mui/icons-material/Close";
import GraphicEqIcon from "@mui/icons-material/GraphicEq";
import { useVoiceTranscription } from "../hooks/useVoiceTranscription";

// Loaded on demand so three.js stays out of the main chat bundle.
const AudioOrbOverlay = React.lazy(() => import("../audio/AudioOrbOverlay"));

const ocrErrorKeys: Record<OcrErrorCode, MessageKey> = {
  unsupportedImage: "chat.ocr.unsupportedImage",
  fileTooLarge: "chat.ocr.fileTooLarge",
  missingBaseUrl: "chat.ocr.missingBaseUrl",
  requestFailed: "chat.ocr.requestFailed",
  invalidResponse: "chat.ocr.invalidResponse",
  emptyContext: "chat.ocr.emptyContext",
  timeout: "chat.ocr.timeout",
  network: "chat.ocr.network",
  unknown: "chat.ocr.unknownError",
};


type ChatComposerProps = React.HTMLAttributes<HTMLDivElement> & {
  /** Read by chatscope's ChatContainer so this wrapper renders in the input slot. */
  as?: unknown;
};

/**
 * Wraps MessageInput so extra controls (the book search toggle) can sit in the
 * same row as the Send button. ChatContainer only renders children it knows,
 * so this element is passed with `as={MessageInput}`.
 */
function ChatComposer(props: ChatComposerProps) {
  const { as, ...rest } = props;
  void as;
  return <div {...rest} />;
}

function formatVoiceDuration(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function ChatPanel() {
  const setMobileView = useChatStore((state) => state.setMobileView);
  const navigate = useNavigate();
  const location = useLocation();

  const [text, setText] = useState("");
  const voice = useVoiceTranscription((transcribed) => {
    setText((current) => `${current}${current && !current.endsWith(" ") ? " " : ""}${transcribed}`);
    requestAnimationFrame(() => chatPanelRef.current?.querySelector<HTMLElement>(".cs-message-input__content-editor")?.focus());
  });
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [voicePlayhead, setVoicePlayhead] = useState(0);
  const [formula, setFormula] = useState("");
  const [mathExpression, setMathExpression] = useState("");
  const [mathMode, setMathMode] = useState(false);
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [attachmentDialogOpen, setAttachmentDialogOpen] = useState(false);
  // Step 1 of the mic button: let the user pick how to record (transcribe vs.
  // the voice orb). The orb itself opens as a full-screen overlay.
  const [voiceMethodDialogOpen, setVoiceMethodDialogOpen] = useState(false);
  const [voiceOrbOpen, setVoiceOrbOpen] = useState(false);
  const [moreMenuAnchor, setMoreMenuAnchor] = useState<HTMLElement | null>(
    null,
  );
  // While on, every outgoing message carries <needToRag>true</needToRag>.
  const [isBookingSearchActive, setIsBookingSearchActive] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<MessageKey | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<{
    code: OcrErrorCode;
    maxFileSizeMb?: number;
  } | null>(null);
  const t = useT();
  // Phones and tablets get the book search switch inside the "more options"
  // menu instead of next to the Send button; larger screens keep the toggle.
  const isMobileOrTablet = useMediaQuery("(max-width:1024px)", {
    noSsr: true,
  });

  const messageListRef = useRef<HTMLDivElement | null>(null);
  const chatPanelRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraRequestGenerationRef = useRef(0);
  const ocrRequestGenerationRef = useRef(0);
  const chatServiceFacade = ChatServiceFacade.getInstance();

  const stopCamera = () => {
    cameraRequestGenerationRef.current += 1;
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
      setCameraOpen(false);
    }
  };

  const conversation = useChatStore((state) => state.selectedConversation);
  const conversationKey = conversation
    ? `${conversation.hash ?? ""}::${conversation.targetJid}`
    : "";
  // همان شناسه‌ای که پیام‌ها با آن ثبت می‌شوند؛ به عنوان conversationId به ویس اورب داده می‌شود.
  const conversationId = conversation
    ? conversation.hash || conversation.targetJid
    : undefined;
  const discardVoice = voice.discard;

  useEffect(() => {
    discardVoice();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVoicePlaying(false);
    setVoicePlayhead(0);
  }, [conversationKey, discardVoice]);

  const messages = useChatStore((state) => state.messages);

  useEffect(() => {
    stopCamera();
    ocrRequestGenerationRef.current += 1;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText("");
    setFormula("");
    setMathExpression("");
    setMathMode(false);
    setSelectedImage(null);
    setAttachmentDialogOpen(false);
    setVoiceMethodDialogOpen(false);
    setVoiceOrbOpen(false);
    setMoreMenuAnchor(null);
    setIsBookingSearchActive(false);
    setCameraError(null);
    setOcrError(null);
    setOcrLoading(false);
  }, [conversationKey]);

  useEffect(() => {
    const video = cameraVideoRef.current;
    if (cameraOpen && video && cameraStreamRef.current) {
      video.srcObject = cameraStreamRef.current;
      void video.play().catch(() => undefined);
    }
  }, [cameraOpen]);

  useEffect(() => {
    return () => {
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    };
  }, []);

  const imagePreviewUrl = useMemo(
    () => (selectedImage ? URL.createObjectURL(selectedImage) : ""),
    [selectedImage],
  );

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
  }, [imagePreviewUrl]);
  useEffect(() => {
    const attachButton = chatPanelRef.current?.querySelector<HTMLButtonElement>(
      ".cs-button--attachment",
    );
    if (attachButton) {
      // The library's attach button now opens the "more options" menu.
      attachButton.setAttribute("aria-label", t("chat.moreOptions"));
      attachButton.setAttribute("title", t("chat.moreOptions"));
      attachButton.setAttribute("aria-haspopup", "menu");
      attachButton.setAttribute(
        "aria-expanded",
        String(Boolean(moreMenuAnchor)),
      );
    }
  }, [conversation, ocrLoading, moreMenuAnchor, t]);

  // --- فیکس مشکل ۱: جلوگیری از پیست شدن استایل/رنگ داخل input ---
  useEffect(() => {
    const editor = chatPanelRef.current?.querySelector<HTMLDivElement>(
      ".cs-message-input__content-editor",
    );

    if (!editor) return;
    editor.dir = "auto";

    const handlePaste = (e: ClipboardEvent) => {
      e.preventDefault();
      const plainText = e.clipboardData?.getData("text/plain") ?? "";
      // execCommand دیپریکیت شده ولی برای insert کردن متن ساده
      // داخل contentEditable هنوز پشتیبانی می‌شه و undo history رو هم حفظ می‌کنه

      document.execCommand("insertText", false, plainText);
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore - execCommand is not typed
    };

    editor.addEventListener("paste", handlePaste);

    return () => {
      editor.removeEventListener("paste", handlePaste);
    };
  }, [conversation]); // اگه کانورسیشن عوض بشه، editor از نو mount می‌شه

  const waitingForBotReply = useChatStore((state) => state.waitingForBotReply);
  // نشانگر فقط در گفتگوی بات و تا زمان دریافت پاسخ آن گفتگو نمایش داده می‌شود.
  const isWaitingForReply = Boolean(
    conversation && isBotConversation(conversation) && waitingForBotReply,
  );
  const canUseMathInput = Boolean(
    conversation && isBotConversation(conversation),
  );
  const mathModeActive = canUseMathInput && mathMode;
  const hasMathFormula = Boolean(formula.trim() || mathExpression.trim());
  const formulaOnlyDraft = !text.trim() && hasMathFormula;

  const handleSend = (
    value: string,
    textContent = value,
    innerText = textContent,
  ) => {
    if (!conversation || ocrLoading) return;
    if (!innerText.trim()) return;

    const shouldSendHash =
      isBotConversation(conversation) && Boolean(conversation.parentHash);
    const sendOptions = { needToRag: isBookingSearchActive };
    try {
      if (shouldSendHash) {
        chatServiceFacade.sendMessage(
          conversation.targetJid,
          innerText,
          conversation.hash,
          sendOptions,
        );
      } else {
        chatServiceFacade.sendMessage(
          conversation.targetJid,
          innerText,
          undefined,
          sendOptions,
        );
      }

      setText("");
      setFormula("");
      setMathExpression("");
      setMathMode(false);
    } catch (error) {
      // Keep the draft if the XMPP socket dropped. Reconnect runs in the
      // client, and the user can retry once the connection is back.
      console.error("Message was not sent:", error);
    }
  };

  const sendDraft = (content: string) => {
    const latex = formula || mathExpression;
    const draft = latex
      ? `${content}${content && !content.endsWith(" ") ? " " : ""}$${latex}$`
      : content;
    handleSend(draft);
  };

  const sendWithFormula = (content: string, latex: string) => {
    handleSend(`${content}${content && !content.endsWith(" ") ? " " : ""}$${latex}$`);
  };

  const handleImageSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    input.value = "";
    if (file) {
      setOcrError(null);
      setSelectedImage(file);
    }
  };

  const openCamera = async () => {
    setCameraError(null);
    // On phones, let the operating system open its camera app. Browser camera
    // previews replace the native controls, including focus and zoom.
    const isTouchDevice = window.matchMedia("(pointer: coarse)").matches;
    if (isTouchDevice && cameraInputRef.current) {
      cameraInputRef.current.click();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("chat.ocr.cameraUnavailable");
      return;
    }
    const requestGeneration = ++cameraRequestGenerationRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      if (requestGeneration !== cameraRequestGenerationRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      cameraStreamRef.current = stream;
      setCameraOpen(true);
    } catch (error) {
      setCameraError(
        error instanceof DOMException &&
          (error.name === "NotAllowedError" || error.name === "SecurityError")
          ? "chat.ocr.cameraPermissionDenied"
          : "chat.ocr.cameraUnavailable",
      );
    }
  };

  const captureCameraImage = () => {
    const video = cameraVideoRef.current;
    if (!video?.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setCameraError("chat.ocr.cameraCaptureFailed");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCameraError("chat.ocr.cameraCaptureFailed");
          return;
        }
        setSelectedImage(
          new File([blob], `camera-${Date.now()}.jpg`, { type: "image/jpeg" }),
        );
        setOcrError(null);
        setCameraError(null);
        stopCamera();
      },
      "image/jpeg",
      0.92,
    );
  };

  const openAttachmentDialog = () => {
    setOcrError(null);
    setCameraError(null);
    setSelectedImage(null);
    setAttachmentDialogOpen(true);
  };

  const openMoreMenu = () => {
    const attachButton = chatPanelRef.current?.querySelector<HTMLElement>(
      ".cs-button--attachment",
    );
    setMoreMenuAnchor(attachButton ?? null);
  };

  const closeMoreMenu = () => setMoreMenuAnchor(null);

  const handleAttachmentMenuClick = () => {
    closeMoreMenu();
    openAttachmentDialog();
  };

  const handleBookingSearchToggle = () => {
    setIsBookingSearchActive((active) => !active);
  };

  const handleBookingSearchMenuClick = () => {
    handleBookingSearchToggle();
    closeMoreMenu();
  };

  // Mic button opens a chooser first; the two methods below run the actual flow.
  const openVoiceMethodDialog = () => {
    if (voice.loading || ocrLoading || isWaitingForReply) return;
    voice.setError("");
    setVoiceMethodDialogOpen(true);
  };

  const closeVoiceMethodDialog = () => setVoiceMethodDialogOpen(false);

  const startRecordingWithTranscription = () => {
    setVoiceMethodDialogOpen(false);
    void voice.toggle();
  };

  const openVoiceOrb = () => {
    setVoiceMethodDialogOpen(false);
    setVoiceOrbOpen(true);
  };

  const closeAttachmentDialog = () => {
    if (ocrLoading) return;
    stopCamera();
    setAttachmentDialogOpen(false);
    setSelectedImage(null);
    setCameraError(null);
    setOcrError(null);
  };

  const extractSelectedImage = async () => {
    if (!selectedImage || ocrLoading) return;
    const requestGeneration = ++ocrRequestGenerationRef.current;
    setOcrLoading(true);
    setOcrError(null);
    try {
      const context = await uploadImageForOcr(selectedImage);
      if (requestGeneration !== ocrRequestGenerationRef.current) return;
      const escapedContext = context
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\n/g, "<br>");
      setText(escapedContext);
      setSelectedImage(null);
      setAttachmentDialogOpen(false);
      requestAnimationFrame(() => {
        chatPanelRef.current
          ?.querySelector<HTMLElement>(".cs-message-input__content-editor")
          ?.focus();
      });
    } catch (error) {
      if (requestGeneration !== ocrRequestGenerationRef.current) return;
      setOcrError(
        error instanceof OcrRequestError
          ? { code: error.code, maxFileSizeMb: error.maxFileSizeMb }
          : { code: "unknown" },
      );
    } finally {
      if (requestGeneration === ocrRequestGenerationRef.current) {
        setOcrLoading(false);
      }
    }
  };

  if (!conversation) {
    return (
      <div className="empty-chat chat-panel-root">
        {/* <div className="mark">S</div> */}
        <div className="mark" aria-label="Simorq">
          <span className="mark-monogram">
            <SimorghLoader />
          </span>
        </div>
        <div className="title">{t("chat.noConversation")}</div>
        <div className="subtitle">{t("chat.pickSomeone")}</div>
      </div>
    );
  }

  return (
    <div
      ref={chatPanelRef}
      className="chat-panel-root"
      style={{ height: "100%", width: "100%" }}
    >
      <ChatContainer>
        <ConversationHeader>
          <ConversationHeader.Back
            onClick={() => {
              if (!leaveMobileChatHistory(navigate, location.state)) {
                setMobileView("list");
              }
            }}
          />

          <UserAvatar name={conversation.targetJid} online={true} />

          <ConversationHeader.Content
            userName={conversation.targetJid}
            info={
              conversation.parentHash ? conversation.title : t("chat.online")
            }
          />
        </ConversationHeader>

        <MessageList
          ref={messageListRef}
          autoScrollToBottom
          typingIndicator={
            isWaitingForReply ? (
              <TypingIndicator content={t("chat.typing")} />
            ) : undefined
          }
        >
          {messages.map((message) => {
            // timeStamp from server, shown under each bubble
            const sentTime = formatMessageTime(message.timestamp);
            const isOutgoing = message.outgoing;

            return (
              <Message
                key={message.id}
                model={{
                  message: message.text,
                  sentTime,
                  direction: message.outgoing ? "outgoing" : "incoming",
                  position: "single",
                }}
              >
                <Message.CustomContent>
                  <div className={isOutgoing ? "outgoing-message-content" : "incoming-message-content"}>
                    <MarkdownMessage content={message.text}/>
                    {!isOutgoing && <MessageActions text={message.text} sentTime={sentTime}/>}
                  </div>
                </Message.CustomContent>
                {isOutgoing && sentTime ? (
                    <Message.Footer sentTime={sentTime}/>
                ) : null}
              </Message>
            );
          })}
        </MessageList>

        <ChatComposer
          as={MessageInput}
          className={[
            "chat-composer",
            isBookingSearchActive && "chat-composer--book-search",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {isBookingSearchActive && (
            <div className="book-search-notice" role="status">
              <MenuBookIcon fontSize="small" aria-hidden="true" />
              <span className="book-search-notice__text">
                <strong>{t("chat.bookSearch.activeTitle")}</strong>{" "}
                {t("chat.bookSearch.activeHint")}
              </span>
              <button
                type="button"
                className="book-search-notice__off"
                onClick={handleBookingSearchToggle}
              >
                {t("chat.bookSearch.turnOff")}
              </button>
            </div>
          )}
          {(mathModeActive ? formula || mathExpression : mathExpression) && (
            <div
              className="chat-composer__preview chat-composer__preview--math"
              aria-live="polite"
              aria-label="پیش‌نمایش محاسبه"
            >
              <MathMessage content={`$${mathModeActive ? formula || mathExpression : mathExpression}$`} />
              <button
                type="button"
                className="chat-composer__preview-clear"
                aria-label="Clear formula"
                title="Clear formula"
                onClick={() => {
                  setFormula("");
                  setMathExpression("");
                }}
              >×</button>
            </div>
          )}
          <div className={`chat-composer__row${voice.recording || voice.previewUrl ? " chat-composer__row--voice-active" : ""}`}>
            {canUseMathInput && (
              <MathInput
                active={mathModeActive}
                previewVisible={Boolean(formula || mathExpression)}
                value={formula}
                onChange={setFormula}
                onInsert={(latex) => {
                  const match = latex.match(/^\$([\s\S]*)\$$/);
                  setMathExpression(match?.[1] ?? latex);
                  setFormula("");
                }}
                onModeChange={(active) => {
                  setMathMode(active);
                  if (!active) setFormula("");
                }}
                onSend={(latex) => {
                  const nextFormula = latex || formula;
                  if (nextFormula) {
                    sendWithFormula(text, nextFormula);
                  }
                }}
              />
            )}
            {!voice.recording && !voice.previewUrl && <MessageInput
                placeholder={t("chat.typeMessage")}
                value={text}
                onChange={setText}
                sendOnReturnDisabled={isMobileOrTablet}
                onSend={(value, textContent, innerText) =>
                  sendDraft(innerText ?? textContent ?? value)
                }
                attachButton={true}
                attachDisabled={ocrLoading}
                sendButton={!formulaOnlyDraft}
                sendDisabled={ocrLoading || !(text.trim() || hasMathFormula)}
                onAttachClick={openMoreMenu}
                className={[
                  "chat-message-input",
                  ocrLoading && "chat-message-input--loading",
                ]
                  .filter(Boolean)
                  .join(" ")}
            />}
            <button type="button" className={`voice-record-button${voice.recording ? " voice-record-button--recording" : ""}`} aria-label={voice.recording ? "Stop recording" : "Record voice message"} title={voice.error || (voice.loading ? "Transcribing…" : voice.recording ? "Stop recording" : "Record voice message")} disabled={voice.loading || ocrLoading || isWaitingForReply} onClick={openVoiceMethodDialog}>
              {voice.loading ? <CircularProgress size={18} color="inherit" /> : voice.recording ? <StopIcon fontSize="small" /> : <MicIcon fontSize="small" />}
            </button>
            {(voice.recording || voice.previewUrl) && (
              <div className={`voice-composer${voice.recording ? " voice-composer--recording" : " voice-composer--preview"}`}>
                {voice.recording ? <>
                  <span className="voice-recording-indicator" aria-label="Recording" />
                  <span className="voice-composer__time">{formatVoiceDuration(voice.duration)}</span>
                  <div className="voice-waveform" role="img" aria-label="Live microphone waveform">
                    {voice.waveform.map((level, index) => <span key={index} style={{ height: `${Math.max(4, level * 28)}px` }} />)}
                  </div>
                  <button type="button" className="voice-composer__button voice-composer__button--cancel" aria-label="Cancel recording" title="Cancel recording" onClick={voice.discard}><CloseIcon fontSize="small" /></button>
                  <button type="button" className="voice-composer__button voice-composer__button--stop" aria-label="Stop recording" title="Stop recording" onClick={() => void voice.toggle()}><StopIcon fontSize="small" /></button>
                </> : <>
                  <audio ref={voiceAudioRef} src={voice.previewUrl} onTimeUpdate={(event) => setVoicePlayhead(event.currentTarget.currentTime)} onEnded={() => { setVoicePlaying(false); setVoicePlayhead(0); }} />
                  <button type="button" className="voice-composer__button" aria-label={voicePlaying ? "Pause preview" : "Play preview"} title={voicePlaying ? "Pause" : "Play"} disabled={voice.loading} onClick={() => {
                    const player = voiceAudioRef.current;
                    if (!player) return;
                    if (player.paused) { void player.play().then(() => setVoicePlaying(true)).catch(() => voice.setError("Could not play this recording.")); }
                    else { player.pause(); setVoicePlaying(false); }
                  }}>{voicePlaying ? <PauseIcon fontSize="small" /> : <PlayArrowIcon fontSize="small" />}</button>
                  <div className="voice-waveform voice-waveform--preview" role="img" aria-label={`Voice preview, ${formatVoiceDuration(voice.duration)}`}>
                    {voice.waveform.map((level, index) => <span key={index} className={voicePlayhead / Math.max(1, voice.duration) >= index / voice.waveform.length ? "is-played" : ""} style={{ height: `${Math.max(4, level * 28)}px` }} />)}
                  </div>
                  <span className="voice-composer__time">{formatVoiceDuration(voice.duration)}</span>
                  <button type="button" className="voice-composer__button voice-composer__button--cancel" aria-label="Delete recording" title="Delete recording" disabled={voice.loading} onClick={() => { voiceAudioRef.current?.pause(); setVoicePlaying(false); voice.discard(); }}><CloseIcon fontSize="small" /></button>
                  <button type="button" className="voice-composer__button voice-composer__button--confirm" aria-label="Confirm and transcribe recording" title="Confirm recording" disabled={voice.loading || ocrLoading || isWaitingForReply} onClick={() => { voiceAudioRef.current?.pause(); setVoicePlaying(false); void voice.confirm(); }}>
                    {voice.loading ? <CircularProgress size={18} color="inherit" /> : <SendRoundedIcon fontSize="small" />}
                  </button>
                </>}
              </div>
            )}
            {voice.error && <span role="alert" className="voice-record-error">{voice.error}</span>}
            {formulaOnlyDraft && (
              <button
                type="button"
                className="math-mode-send"
                aria-label="Send formula"
                title="Send formula"
                disabled={ocrLoading}
                onClick={() => sendDraft(text)}
              >
                <SendRoundedIcon fontSize="small" aria-hidden="true" />
              </button>
            )}
            {!isMobileOrTablet && (
              <button
                type="button"
                role="switch"
                aria-checked={isBookingSearchActive}
                aria-label={t("chat.bookSearch.label")}
                title={
                  isBookingSearchActive
                    ? t("chat.bookSearch.disableHint")
                    : t("chat.bookSearch.enableHint")
                }
                className={`book-search-toggle${isBookingSearchActive ? " book-search-toggle--on" : ""}`}
                onClick={handleBookingSearchToggle}
              >
                {isBookingSearchActive ? (
                  <MenuBookIcon fontSize="small" aria-hidden="true" />
                ) : (
                  <MenuBookOutlinedIcon fontSize="small" aria-hidden="true" />
                )}
                <span className="book-search-toggle__label" aria-hidden="true">
                  {t("chat.bookSearch.label")}
                </span>
                <span className="book-search-toggle__state" aria-hidden="true">
                  {isBookingSearchActive
                    ? t("chat.bookSearch.on")
                    : t("chat.bookSearch.off")}
                </span>
              </button>
            )}
          </div>
        </ChatComposer>
      </ChatContainer>
      <Menu
        className="chat-more-menu"
        anchorEl={moreMenuAnchor}
        open={Boolean(moreMenuAnchor)}
        onClose={closeMoreMenu}
        anchorOrigin={{ vertical: "top", horizontal: "left" }}
        transformOrigin={{ vertical: "bottom", horizontal: "left" }}
      >
        <MenuItem onClick={handleAttachmentMenuClick} disabled={ocrLoading}>
          <ListItemIcon>
            <AttachFileIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary={t("chat.menu.attachment")} />
        </MenuItem>
        {isMobileOrTablet && (
          <MenuItem
            role="menuitemcheckbox"
            aria-checked={isBookingSearchActive}
            selected={isBookingSearchActive}
            onClick={handleBookingSearchMenuClick}
          >
            <ListItemIcon>
              {isBookingSearchActive ? (
                <MenuBookIcon fontSize="small" />
              ) : (
                <MenuBookOutlinedIcon fontSize="small" />
              )}
            </ListItemIcon>
            <ListItemText
              primary={t("chat.bookSearch.label")}
              secondary={
                isBookingSearchActive
                  ? t("chat.bookSearch.on")
                  : t("chat.bookSearch.off")
              }
            />
            {isBookingSearchActive && (
              <CheckIcon fontSize="small" className="chat-more-menu__check" />
            )}
          </MenuItem>
        )}
      </Menu>
      {/* open modal for upload image and extract text from it */}
      <Dialog
        className="ocr-attachment-dialog"
        open={attachmentDialogOpen}
        onClose={closeAttachmentDialog}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle className="ocr-dialog-title">
          <span className="ocr-dialog-title__mark" aria-hidden="true" />
          <span>
            <strong>
              {cameraOpen
                ? t("chat.ocr.cameraPreview")
                : selectedImage
                  ? t("chat.ocr.previewTitle")
                  : t("chat.ocr.attachTitle")}
            </strong>
            <small>
              {cameraOpen
                ? t("chat.ocr.cameraPreviewHint")
                : selectedImage
                  ? t("chat.ocr.replaceHint")
                  : t("chat.ocr.chooseImageHint")}
            </small>
          </span>
        </DialogTitle>
        <DialogContent className="ocr-dialog-content">
          <input
            ref={fileInputRef}
            className="ocr-file-input"
            type="file"
            accept="image/jpeg,image/jfif,image/png,image/webp,.jfif"
            onChange={handleImageSelected}
            tabIndex={-1}
            aria-hidden="true"
          />
          <input
            ref={cameraInputRef}
            className="ocr-file-input"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleImageSelected}
            tabIndex={-1}
            aria-hidden="true"
          />
          {cameraOpen ? (
            <div className="ocr-camera-preview">
              <video
                ref={cameraVideoRef}
                autoPlay
                playsInline
                muted
                aria-label={t("chat.ocr.cameraPreview")}
              />
              <button
                type="button"
                className="ocr-dialog-button ocr-dialog-button--primary"
                onClick={captureCameraImage}
              >
                {t("chat.ocr.takePhoto")}
              </button>
            </div>
          ) : selectedImage && imagePreviewUrl ? (
            <div className="ocr-image-dialog-preview">
              <img src={imagePreviewUrl} alt={t("chat.ocr.previewTitle")} />
              <div>{selectedImage.name}</div>
              <button
                type="button"
                className="ocr-dialog-button"
                onClick={() => fileInputRef.current?.click()}
              >
                {t("chat.ocr.chooseAnotherImage")}
              </button>
              <button
                type="button"
                className="ocr-dialog-button"
                onClick={() => void openCamera()}
              >
                {t("chat.ocr.openCamera")}
              </button>
            </div>
          ) : (
            <div className="ocr-image-dialog-preview">
              <div className="ocr-choice-grid">
                <button
                  type="button"
                  className="ocr-choice-card"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <span
                    className="ocr-choice-card__icon ocr-choice-card__icon--file"
                    aria-hidden="true"
                  />
                  <strong>{t("chat.ocr.chooseImage")}</strong>
                  <small>{t("chat.ocr.chooseFileHint")}</small>
                </button>
                <button
                  type="button"
                  className="ocr-choice-card"
                  onClick={() => void openCamera()}
                >
                  <span
                    className="ocr-choice-card__icon ocr-choice-card__icon--camera"
                    aria-hidden="true"
                  />
                  <strong>{t("chat.ocr.openCamera")}</strong>
                  <small>{t("chat.ocr.openCameraHint")}</small>
                </button>
              </div>
            </div>
          )}
          {cameraError && (
            <div className="ocr-error" role="alert">
              {t(cameraError)}
            </div>
          )}
          {ocrError && (
            <div className="ocr-error" role="alert">
              {t(ocrErrorKeys[ocrError.code], {
                maxMB: ocrError.maxFileSizeMb ?? 5,
              })}
            </div>
          )}
        </DialogContent>
        <DialogActions className="ocr-dialog-actions">
          <button
            type="button"
            className="ocr-dialog-button"
            onClick={closeAttachmentDialog}
          >
            {t("chat.ocr.cancel")}
          </button>
          <button
            type="button"
            className="ocr-dialog-button ocr-dialog-button--primary"
            disabled={!selectedImage || ocrLoading}
            onClick={extractSelectedImage}
          >
            {ocrLoading ? (
              <>
                <CircularProgress size={16} color="inherit" />{" "}
                {t("chat.ocr.extracting")}
              </>
            ) : (
              t("chat.ocr.extractText")
            )}
          </button>
        </DialogActions>
      </Dialog>
      {/* Mic button step 1: pick between transcribing and the voice orb. */}
      <Dialog
        className="voice-method-dialog"
        open={voiceMethodDialogOpen}
        onClose={closeVoiceMethodDialog}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle className="ocr-dialog-title">
          <span className="ocr-dialog-title__mark" aria-hidden="true" />
          <span>
            <strong>{t("chat.voice.chooseTitle")}</strong>
            <small>{t("chat.voice.chooseHint")}</small>
          </span>
        </DialogTitle>
        <DialogContent className="ocr-dialog-content">
          <div className="voice-method-grid">
            <button
              type="button"
              className="voice-method-card"
              onClick={startRecordingWithTranscription}
            >
              <span className="voice-method-card__icon" aria-hidden="true">
                <MicIcon fontSize="small" />
              </span>
              <strong>{t("chat.voice.method1.title")}</strong>
              <small>{t("chat.voice.method1.hint")}</small>
            </button>
            <button
              type="button"
              className="voice-method-card"
              onClick={openVoiceOrb}
            >
              <span className="voice-method-card__icon" aria-hidden="true">
                <GraphicEqIcon fontSize="small" />
              </span>
              <strong>{t("chat.voice.method2.title")}</strong>
              <small>{t("chat.voice.method2.hint")}</small>
            </button>
          </div>
        </DialogContent>
      </Dialog>
      {voiceOrbOpen && (
        <React.Suspense fallback={null}>
          <AudioOrbOverlay
            title={t("chat.voice.orb.title")}
            hint={t("chat.voice.orb.hint")}
            closeLabel={t("chat.voice.orb.close")}
            onClose={() => setVoiceOrbOpen(false)}
            conversationId={conversationId}
          />
        </React.Suspense>
      )}
    </div>
  );
}
