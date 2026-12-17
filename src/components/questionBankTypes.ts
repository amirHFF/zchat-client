export type GradeEnum = "SEVENTH" | "EIGHTH" | "NINTH" | "TENTH" | "ELEVENTH" | "TWELFTH";
export type Filter = { keyword?: string; title?: string; content?: string; topic?: string[]; courseSubject?: string; grade?: GradeEnum; sourceTypes?: string[]; questionSources?: string[]; types?: string[]; minDifficulty?: number; maxDifficulty?: number; minYear?: number; maxYear?: number; tags?: string[]; matchAllTags?: boolean };
export type Slice = { label: string; filter: Filter; count: number; sortBy?: string; sortDir?: string };
export type SearchRequest = { commonFilter?: Filter; slices: Slice[]; allowPartial?: boolean; excludeIds?: string[] };
export type Question = { id?: string; title?: string; content?: string; options?: unknown; assets?: { contentType?: string; data?: string }[]; courseSubject?: { code?: string; title?: string }; grade?: string; topic?: { code?: string; title?: string }; difficulty?: number; type?: string; sourceType?: string; year?: number; tags?: string[] };
export type SearchResponse = { complete?: boolean; requested?: number; returned?: number; shortfalls?: string[]; items?: Question[]; slices?: { index?: number; label?: string; ids?: string[] }[] };
