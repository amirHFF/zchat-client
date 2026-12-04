import React from "react";
import katex from "katex";
import { splitMathText } from "../utils/mathText";

type Props = { content: string };

export default function MathMessage({ content }: Props) {
  return <span className="math-message">{splitMathText(content).map((segment, index) => {
    if (segment.type === "text") return <span dir="auto" key={index}>{segment.value}</span>;
    const html = katex.renderToString(segment.latex, {
      throwOnError: false,
      trust: false,
      displayMode: Boolean(segment.display),
    });
    return <span className={segment.display ? "math-message__display" : "math-message__inline"} dir="ltr" key={index} dangerouslySetInnerHTML={{ __html: html }} />;
  })}</span>;
}
