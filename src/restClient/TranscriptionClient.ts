const transcriptionBaseUrl = import.meta.env.VITE_OCR_BASE_URL;

export async function transcribeAudio(file: File): Promise<string> {
  if (!transcriptionBaseUrl?.trim()) throw new Error("Transcription service unavailable");
  const formData = new FormData();
  formData.append("audio", file);
  const response = await fetch(`${transcriptionBaseUrl.replace(/\/+$/, "")}/ai/transcribe`, {
    method: "POST",
    headers: { Accept: "*/*" },
    body: formData,
  });
  if (!response.ok) throw new Error("Transcription request failed");
  const payload: unknown = await response.json();
  const text =
    typeof payload === "object" && payload !== null && "text" in payload
      ? (payload as { text?: unknown }).text
      : undefined;
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("Transcription returned no text");
  }
  return text;
}
