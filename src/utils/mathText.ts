export type MessageSegment =
  | { type: "text"; value: string }
  | { type: "math"; latex: string; display?: boolean };

export function normalizeLatex(latex: string): string {
  return latex.replace(/\\placeholder\{(?:.*?)\}/g, "").trim();
}

export function splitMathText(input: string): MessageSegment[] {
  const segments: MessageSegment[] = [];
  const pattern = /(?<!\\)\$\$([\s\S]*?)(?<!\\)\$\$|(?<!\\)\$([^\n$]*?)(?<!\\)\$/g;
  let cursor = 0;
  for (const match of input.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > cursor) segments.push({ type: "text", value: input.slice(cursor, index) });
    const display = match[1] !== undefined;
    segments.push({ type: "math", latex: normalizeLatex(display ? match[1] : match[2]), ...(display ? { display: true } : {}) });
    cursor = index + match[0].length;
  }
  if (cursor < input.length) segments.push({ type: "text", value: input.slice(cursor) });
  return segments.length ? segments : [{ type: "text", value: input }];
}
