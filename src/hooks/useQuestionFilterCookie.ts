import { useEffect, useState } from "react";
import type { Filter, Slice } from "../components/questionBankTypes";
type Saved = { commonFilter: Filter; slices: Slice[]; allowPartial: boolean };
const key = "question-bank-filters";
function read(): Saved | null { try { const raw = document.cookie.split("; ").find(x => x.startsWith(`${key}=`))?.slice(key.length + 1); if (!raw) return null; const x = JSON.parse(decodeURIComponent(raw)); if (!x || typeof x !== "object" || !Array.isArray(x.slices) || !x.commonFilter) return null; return x; } catch { return null; } }
export function useQuestionFilterCookie() {
 const [saved, setSaved] = useState<Saved | null>(read);
 useEffect(() => { const timer = setTimeout(() => { if (!saved) return; const value = encodeURIComponent(JSON.stringify(saved)); if (value.length > 3800) { console.warn("Question bank filters exceed cookie capacity"); return; } document.cookie = `${key}=${value}; Max-Age=7776000; Path=/; SameSite=Lax`; }, 400); return () => clearTimeout(timer); }, [saved]);
 return { saved, save: setSaved, clear: () => { document.cookie = `${key}=; Max-Age=0; Path=/; SameSite=Lax`; setSaved(null); } };
}
