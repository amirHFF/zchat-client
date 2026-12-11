import React, { useEffect, useState } from "react";
import { useLanguageStore } from "../i18n/languageStore";
import "./PwaInstallPrompt.css";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
const seenKey = "zchat.pwa-install-prompt-seen";

export default function PwaInstallPrompt() {
  const locale = useLanguageStore((state) => state.locale);
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(
    null,
  );
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (
      localStorage.getItem(seenKey) === "1" ||
      window.matchMedia("(display-mode: standalone)").matches
    )
      return;
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
      setVisible(true);
      localStorage.setItem(seenKey, "1");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  if (!visible) return null;
  const fa = locale === "fa";
  const close = () => setVisible(false);
  return (
    <aside className="pwa-install" dir={fa ? "rtl" : "ltr"} role="status">
      <span>
        {fa
          ? "اپ را به صفحه اصلی اضافه کنید"
          : "Add the app to your home screen"}
      </span>
      {installEvent ? (
        <button
          onClick={() => {
            void installEvent.prompt();
            close();
          }}
        >
          {fa ? "افزودن" : "Add"}
        </button>
      ) : (
        <span>
          {fa
            ? "از منوی مرورگر، افزودن به صفحه اصلی را انتخاب کنید"
            : "Choose Add to Home Screen from your browser menu"}
        </span>
      )}
      <button
        className="pwa-install__close"
        aria-label={fa ? "بستن" : "Dismiss"}
        onClick={close}
      >
        ×
      </button>
    </aside>
  );
}
