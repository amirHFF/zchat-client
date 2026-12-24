import React, { useEffect, useRef } from "react";
import FunctionsOutlinedIcon from "@mui/icons-material/FunctionsOutlined";
import type { VirtualKeyboardLayout } from "mathlive";

const CHAT_NUMERIC_LAYOUT: VirtualKeyboardLayout = {
  id: "chat-numeric",
  label: "123",
  labelClass: "MLK__tex-math",
  tooltip: "Numeric",
  rows: [
    ["x", "y", "\\pi", "\\exponentialE", "[7]", "[8]", "[9]", "\\times", "[/]"],
    [
      { latex: "#@^2", label: "x²" },
      { latex: "\\frac{#@}{#?}", label: "□⁄□" },
      { latex: "\\sqrt{#0}", label: "√□" },
      { latex: "\\left|#@\\right|", label: "|□|" },
      "[4]",
      "[5]",
      "[6]",
      "[+]",
      "[-]",
    ],
    [
      "<",
      ">",
      "\\neq",
      "\\approx",
      "[1]",
      "[2]",
      "[3]",
      "[=]",
      { label: "[backspace]", width: 1 },
    ],
    [
      { latex: "\\operatorname{ans}", label: "ans" },
      { latex: ",", label: "," },
      "[(]",
      "[)]",
      "[0]",
      "[.]",
      "[left]",
      "[right]",
      "[return]",
    ],
  ],
};

const CHAT_FUNCTIONS_LAYOUT: VirtualKeyboardLayout = {
  id: "chat-functions",
  label: "f(x)",
  tooltip: "Functions",
  rows: [
    [
      { latex: "\\sin(#?)", label: "sin", width: 1.5 },
      { latex: "\\cos(#?)", label: "cos", width: 1.5 },
      { latex: "\\tan(#?)", label: "tan", width: 1.5 },
      { latex: "\\%", label: "%" },
      "!",
      "\\$",
      "^\\circ",
    ],
    [
      { latex: "\\arcsin(#?)", label: "sin<sup>-1</sup>", width: 1.5 },
      { latex: "\\arccos(#?)", label: "cos<sup>-1</sup>", width: 1.5 },
      { latex: "\\arctan(#?)", label: "tan<sup>-1</sup>", width: 1.5 },
      "\\{",
      "\\}",
      "\\le",
      "\\ge",
    ],
    [
      { latex: "\\ln(#?)", label: "ln", width: 1.5 },
      { latex: "\\log_{10}(#?)", label: "log<sub>10</sub>", width: 1.5 },
      { latex: "\\log(#?)", label: "log", width: 1.5 },
      {
        latex: "\\frac{\\mathrm{d}}{\\mathrm{d}x}",
        label: "<sup>d</sup>&frasl;<sub>dx</sub>",
      },
      "\\int_{#?}^{#?}",
      "\\imaginaryI",
      { label: "[backspace]", width: 1 },
    ],
    [
      { latex: "\\exponentialE^{#?}", label: "e<sup>#</sup>", width: 1.5 },
      { latex: "10^{#?}", label: "10<sup>#</sup>", width: 1.5 },
      { latex: "\\sqrt[3]{#?}", label: "<sup>3</sup>&radic;□", width: 1.5 },
      "\\frac{#@}{#?}",
      "[left]",
      "[right]",
      "[return]",
    ],
  ],
};

const CHAT_FINAL_SYMBOLS_LAYOUT: VirtualKeyboardLayout = {
  id: "chat-final-symbols",
  label: "#&¬",
  tooltip: "Symbols",
  rows: [
    [
      "\\infty",
      "\\div",
      "\\ne",
      "\\land",
      "\\lor",
      "\\neg",
      "\\otimes",
      "[",
      "]",
    ],
    [
      "\\Vert",
      "\\perp",
      "\\in",
      "\\subset",
      "\\subseteq",
      "\\angle",
      "\\to",
      { latex: "\\left|#@\\right|", label: "|□|" },
      { latex: "\\lfloor #@\\rfloor", label: "⌊□⌋" },
    ],
    [
      { latex: "(#@)", label: "(·)" },
      { latex: "(#@:#?)", label: "(:)" },
      { latex: "(\\therefore)", label: "(∴)" },
      "\\backslash",
      { latex: "\\&", label: "&" },
      "@",
      { latex: "\\#", label: "#" },
      "\\$",
      "[backspace]",
    ],
    [
      ";",
      ":",
      "'",
      '\\text{"}',
      ",",
      "\\prime",
      "[left]",
      "[right]",
      "[return]",
    ],
  ],
};

// Keep four tabs in the same order as the requested keyboard and remove Greek.
const CHAT_KEYBOARD_LAYOUTS = [
  CHAT_NUMERIC_LAYOUT,
  CHAT_FUNCTIONS_LAYOUT,
  "alphabetic",
  CHAT_FINAL_SYMBOLS_LAYOUT,
] as const;

declare module "react" {
  // React 19 exposes custom element typing through its JSX namespace.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "math-field": React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > & {
        value?: string;
        defaultMode?: "inline-math" | "math" | "text";
        mathVirtualKeyboardPolicy?: "auto" | "manual";
      };
    }
  }
}

type Props = {
  active: boolean;
  previewVisible: boolean;
  value: string;
  onChange: (value: string) => void;
  onInsert: (latex: string) => void;
  onSend: (latex?: string) => void;
  onModeChange: (active: boolean) => void;
};

export default function MathInput({
  active,
  previewVisible,
  value,
  onChange,
  onInsert,
  onSend,
  onModeChange,
}: Props) {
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

  const insertFormula = () => {
    const field = fieldRef.current as (HTMLElement & { value: string }) | null;
    const latex = field?.value?.trim() ? field.value : value;
    if (!latex.trim()) return;
    onInsert(`$${latex}$`);
  };

  useEffect(() => {
    if (!active) return;
    let disposed = false;
    let keyboardApi: typeof window.mathVirtualKeyboard | undefined;
    const syncKeyboard = () => {
      const visible = Boolean(keyboardApi?.visible);
      if (keyboardContainerRef.current) {
        keyboardContainerRef.current.style.height = visible
          ? "min(38vh, 320px)"
          : "0px";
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
      keyboardApi.layouts = CHAT_KEYBOARD_LAYOUTS;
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
      // MathLive's virtual keyboard is shared by the page. Restore its defaults
      // when the chat editor closes so other mathfields keep their normal tabs.
      if (keyboardApi) keyboardApi.layouts = "default";
    };
  }, [active]);

  return (
    <div
      className={`math-input${previewVisible ? " math-input--above-preview" : ""}`}
    >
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
      >
        √x
      </button>
      {active && (
        <div className="math-input__editor">
          <math-field
            ref={fieldRef as React.Ref<HTMLElement>}
            value={value}
            defaultMode="math"
            mathVirtualKeyboardPolicy="manual"
            onInput={(event) => {
              const target = event.currentTarget as HTMLElement & {
                value: string;
              };
              onChange(target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (!event.shiftKey) {
                  const fieldValue = (
                    event.currentTarget as HTMLElement & { value: string }
                  ).value;
                  onSend(fieldValue || value);
                }
              }
            }}
          />
          <div className="math-input__toolbar">
            <button
              type="button"
              className="math-input__insert"
              aria-label="Insert formula"
              title="Insert formula"
              onPointerDown={(event) => event.preventDefault()}
              onClick={insertFormula}
            >
              <FunctionsOutlinedIcon fontSize="small" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="math-input__close"
              aria-label="بستن ویرایشگر فرمول"
              title="بستن ویرایشگر فرمول"
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => onModeChange(false)}
            >
              ×
            </button>
          </div>
          <div ref={keyboardContainerRef} className="math-input__keyboard" />
        </div>
      )}
    </div>
  );
}
