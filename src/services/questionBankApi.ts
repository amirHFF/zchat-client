import keycloak from "../auth/Keycloak";
import type { SearchRequest, SearchResponse } from "../components/questionBankTypes";
export type CourseOption = { id: number; code: string; faTitle: string | null; enTitle: string | null };
async function fetchBasicInfo(category: string): Promise<CourseOption[]> {
  const response = await fetch(`${import.meta.env.VITE_API_ORCHESTRATOR_URL}/basic-info/${encodeURIComponent(category)}`, { headers: { Accept: "*/*", Authorization: `Bearer ${keycloak.token}` } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const result: CourseOption[] = await response.json();
  return Array.isArray(result) ? result.filter(item => typeof item.code === "string") : [];
}
export const getCourseOptions = (): Promise<CourseOption[]> => fetchBasicInfo("COURSE");
export const getTopicOptions = (courseCode: string): Promise<CourseOption[]> => fetchBasicInfo(courseCode);
export async function searchQuestions(body: SearchRequest): Promise<SearchResponse> {
  const compact = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      const items = value.map(compact).filter(item => item !== undefined);
      return items.length ? items : undefined;
    }
    if (value && typeof value === "object") {
      const entries = Object.entries(value as Record<string, unknown>)
        .map(([key, item]) => [key, compact(item)] as const)
        .filter(([, item]) => item !== undefined);
      return entries.length ? Object.fromEntries(entries) : undefined;
    }
    if (typeof value === "string") return value.trim() || undefined;
    return value;
  };
  const payload = compact(body) as SearchRequest;
  const response = await fetch(`${import.meta.env.VITE_API_ORCHESTRATOR_URL}/questions/advanced-search`, { method: "POST", headers: { Accept: "*/*", "Content-Type": "application/json", Authorization: `Bearer ${keycloak.token}` }, body: JSON.stringify(payload) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
