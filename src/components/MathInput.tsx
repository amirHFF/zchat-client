import React, { useEffect, useRef } from "react";

declare module "react" {
  // React 19 exposes custom element typing through its JSX namespace.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "math-field": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        value?: string;
        defaultMode?: "inline-math" | "math" | "text";
        mathVirtualKeyboardPolicy?: "auto" | "manual";
      };
    }
  }
}

type Props = {
  active: boolean;
  value: string;
  onChange: (value: string) => void;
  onSend: (latex?: string) => void;
  onModeChange: (active: boolean) => void;
};

export default function MathInput({ active, value, onChange, onSend, onModeChange }: Props) {
  const fieldRef = useRef<HTMLElement | null>(null);
  const keyboardContainerRef = useRef<HTMLDivElement | null>(null);
  const mathLiveReadyRef = useRef<Promise<void> | null>(null);
  const openingRef = useRef(false);

  const ensureMathLive = () => {
    if (!mathLiveReadyRef.current) {
      mathLiveReadyRef.current = import("mathlive")
        .then(() => customElements.whenDefined("math-field"))
        .then(() => undefined);
    }
    return mathLiveReadyRef.current;
  };

  useEffect(() => {
    if (!active) return;
    let disposed = false;
    let keyboardApi: typeof window.mathVirtualKeyboard | undefined;
    const syncKeyboard = () => {
      const visible = Boolean(keyboardApi?.visible);
      if (keyboardContainerRef.current) {
        keyboardContainerRef.current.style.height = visible ? "min(38vh, 320px)" : "0px";
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        keyboardApi?.hide();
      }
    };
    void ensureMathLive().then(() => {
      if (disposed) return;
      keyboardApi = window.mathVirtualKeyboard;
      keyboardApi.container = keyboardContainerRef.current;
      keyboardApi.addEventListener("virtual-keyboard-toggle", syncKeyboard);
      syncKeyboard();
    });
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      disposed = true;
      window.removeEventListener("keydown", handleKeyDown);
      keyboardApi?.removeEventListener("virtual-keyboard-toggle", syncKeyboard);
      if (keyboardApi?.visible) keyboardApi.hide();
    };
  }, [active]);

  return (
    <div className="math-input">
      <button
        type="button"
        className="math-input__toggle"
        aria-label="باز کردن ویرایشگر فرمول"
        title="باز کردن ویرایشگر فرمول"
        aria-expanded={active}
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => {
          if (active) {
            onModeChange(false);
            return;
          }
          if (openingRef.current) return;
          openingRef.current = true;
          void ensureMathLive().then(() => {
            openingRef.current = false;
            onModeChange(true);
          });
        }}
      >√x</button>
      {active && <div className="math-input__editor">
        <math-field
          ref={fieldRef as React.Ref<HTMLElement>}
          value={value}
          defaultMode="math"
          mathVirtualKeyboardPolicy="manual"
          onInput={(event) => {
            const target = event.currentTarget as HTMLElement & { value: string };
            onChange(target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              if (!event.shiftKey) {
                const fieldValue = (event.currentTarget as HTMLElement & { value: string }).value;
                onSend(fieldValue || value);
              }
            }
          }}
        />
        <div className="math-input__toolbar">
          <button type="button" className="math-input__close" aria-label="بستن ویرایشگر فرمول" title="بستن ویرایشگر فرمول" onPointerDown={(event) => event.preventDefault()} onClick={() => onModeChange(false)}>×</button>
        </div>
        <div ref={keyboardContainerRef} className="math-input__keyboard" />
      </div>}
    </div>
  );
}
