import React, { useRef, useState } from "react";
import IconButton from "@mui/material/IconButton";
// import ThumbUpAltOutlinedIcon from "@mui/icons-material/ThumbUpAltOutlined";
// import ThumbDownAltOutlinedIcon from "@mui/icons-material/ThumbDownAltOutlined";
import ContentCopyOutlinedIcon from "@mui/icons-material/ContentCopyOutlined";
import CheckIcon from "@mui/icons-material/Check";
import "./MessageActions.css";

type Props = { text: string; sentTime?: string };

export default function MessageActions({ text, sentTime }: Props) {
  const [copied, setCopied] = useState(false);
  const copyButtonRef = useRef<HTMLButtonElement | null>(null);

  const getRenderedMessageText = () => {
    const messageElement = copyButtonRef.current
      ?.closest(".incoming-message-content")
      ?.querySelector<HTMLElement>(".md-message");
    if (!messageElement) return text;

    // KaTeX contains both hidden MathML and visual HTML. Use only its visual
    // branch so copied formulas don't contain duplicate or raw LaTeX content.
    const rendered = messageElement.cloneNode(true) as HTMLElement;
    rendered.querySelectorAll<HTMLElement>(".katex").forEach((formula) => {
      const visualFormula = formula.querySelector<HTMLElement>(".katex-html");
      formula.replaceWith(document.createTextNode(
        visualFormula?.innerText || visualFormula?.textContent || formula.textContent || "",
      ));
    });

    // innerText preserves Markdown block breaks and the browser's displayed
    // text order. Attach offscreen briefly because detached nodes have no layout.
    const staging = document.createElement("div");
    staging.style.cssText = "position:fixed;left:-10000px;top:0;width:max-content;max-width:80vw;opacity:0;pointer-events:none";
    staging.append(rendered);
    document.body.append(staging);
    const visibleText = rendered.innerText.trim();
    staging.remove();
    return visibleText || text;
  };

  const handleCopy = async () => {
    const copyText = getRenderedMessageText();
    if (!copyText.trim() || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(copyText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard access can be unavailable in insecure contexts.
    }
  };

  return (
    <div className="message-actions">
      {/* <IconButton className="message-actions__button" size="small" aria-label="Like" onClick={() => {}}>
        <ThumbUpAltOutlinedIcon fontSize="small" />
      </IconButton> */}
      {/* <IconButton className="message-actions__button" size="small" aria-label="Dislike" onClick={() => {}}>
        <ThumbDownAltOutlinedIcon fontSize="small" />
      </IconButton> */}
      <IconButton
        ref={copyButtonRef}
        className="message-actions__button"
        size="small"
        aria-label="Copy message"
        onClick={handleCopy}
        disabled={!text.trim()}
      >
        {copied ? (
          <CheckIcon fontSize="small" />
        ) : (
          <ContentCopyOutlinedIcon fontSize="small" />
        )}
      </IconButton>
      {sentTime && <span className="message-actions__time">{sentTime}</span>}
    </div>
  );
}
