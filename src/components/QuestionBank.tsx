import React, { useEffect, useState } from "react";
import Autocomplete from "@mui/material/Autocomplete";
import TextField from "@mui/material/TextField";
import katex from "katex";
import { useQuestionBank } from "../hooks/useQuestionBank";
import { useQuestionFilterCookie } from "../hooks/useQuestionFilterCookie";
import type { Filter, Slice } from "./questionBankTypes";
import {
  getCourseOptions,
  getTopicOptions,
  type CourseOption,
} from "../services/questionBankApi";
import { useT } from "../i18n/useT";
import MarkdownMessage from "./MarkdownMessage";
import "./QuestionBank.css";

const grades = ["SEVENTH", "EIGHTH", "NINTH", "TENTH", "ELEVENTH", "TWELFTH"];
const questionTypes = [
  "DESCRIPTIVE",
  "MULTIPLE_CHOICE",
  "FILL_IN_BLANK",
  "TRUE_FALSE",
  "MATCHING",
  "SHORT_ANSWER",
];
const sourceTypes = [
  "KONKUR",
  "FINAL_EXAM",
  "TEXTBOOK",
  "EXAM",
  "TEACHER_QUIZ",
];
const sortFields = ["difficulty", "year", "createdAt", "title"];
const MIN_QUESTION_YEAR = 1385;
const MAX_QUESTION_YEAR = Number.parseInt(
  new Intl.DateTimeFormat("en-US-u-ca-persian", { year: "numeric" })
    .formatToParts(new Date())
    .find((part) => part.type === "year")?.value ?? "",
  10,
) || new Date().getFullYear() - 621;

function makeDocxBlob(lines: string[], fontSize: number): Blob {
  const encoder = new TextEncoder();
  const xmlEscape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const mathToOmml = (tex: string) => {
    try {
      const mathml = new DOMParser().parseFromString(katex.renderToString(tex, { output: "mathml", throwOnError: false }), "text/html").querySelector("math");
      if (!mathml) return `<m:oMath><m:r><m:t>${xmlEscape(tex)}</m:t></m:r></m:oMath>`;
      const convert = (node: Element): string => {
        const children = Array.from(node.children).map(convert).join("");
        const name = node.localName;
        if (["math", "semantics", "mrow", "mstyle", "mpadded", "mphantom"].includes(name)) return children;
        if (["mi", "mn", "mo", "mtext"].includes(name)) return `<m:r><m:t xml:space="preserve">${xmlEscape(node.textContent ?? "")}</m:t></m:r>`;
        if (name === "mfrac") return `<m:f><m:num>${convert(node.children[0])}</m:num><m:den>${convert(node.children[1])}</m:den></m:f>`;
        if (name === "msup") return `<m:sSup><m:e>${convert(node.children[0])}</m:e><m:sup>${convert(node.children[1])}</m:sup></m:sSup>`;
        if (name === "msub") return `<m:sSub><m:e>${convert(node.children[0])}</m:e><m:sub>${convert(node.children[1])}</m:sub></m:sSub>`;
        if (name === "msubsup") return `<m:sSubSup><m:e>${convert(node.children[0])}</m:e><m:sub>${convert(node.children[1])}</m:sub><m:sup>${convert(node.children[2])}</m:sup></m:sSubSup>`;
        if (name === "msqrt") return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${children}</m:e></m:rad>`;
        if (name === "mroot") return `<m:rad><m:deg>${convert(node.children[1])}</m:deg><m:e>${convert(node.children[0])}</m:e></m:rad>`;
        if (name === "mfenced") return `<m:d><m:dPr><m:begChr m:val="${xmlEscape(node.getAttribute("open") ?? "(")}"/><m:endChr m:val="${xmlEscape(node.getAttribute("close") ?? ")")}"/></m:dPr><m:e>${children}</m:e></m:d>`;
        return children;
      };
      return `<m:oMath>${convert(mathml)}</m:oMath>`;
    } catch {
      return `<m:oMath><m:r><m:t>${xmlEscape(tex)}</m:t></m:r></m:oMath>`;
    }
  };
  const lineToXml = (line: string) => {
    const formulas: string[] = [];
    const text = line.replace(/\\\[([\s\S]+?)\\\]|\\\((.+?)\\\)|\$\$([\s\S]+?)\$\$|\$([^$\n]+)\$/g, (_match, display: string | undefined, inlineParen: string | undefined, displayDollar: string | undefined, inlineDollar: string | undefined) => {
      const tex = display ?? inlineParen ?? displayDollar ?? inlineDollar ?? "";
      const marker = `\u0001M${formulas.length}\u0001`;
      formulas.push(mathToOmml(tex));
      return marker;
    });
    let body = "";
    let cursor = 0;
    // eslint-disable-next-line no-control-regex
    for (const match of text.matchAll(/\u0001M(\d+)\u0001/g)) {
      const start = match.index ?? cursor;
      if (start > cursor) body += `<w:r><w:rPr><w:rtl/><w:sz w:val="${fontSize * 2}"/></w:rPr><w:t xml:space="preserve">${xmlEscape(text.slice(cursor, start))}</w:t></w:r>`;
      body += formulas[Number(match[1])];
      cursor = start + match[0].length;
    }
    if (cursor < text.length || !body) body += `<w:r><w:rPr><w:rtl/><w:sz w:val="${fontSize * 2}"/></w:rPr><w:t xml:space="preserve">${xmlEscape(text.slice(cursor))}</w:t></w:r>`;
    const isDisplayMath = /^\s*(\\\[|\$\$)/.test(line) && formulas.length === 1;
    return `<w:p><w:pPr><w:bidi/><w:jc w:val="${isDisplayMath ? "center" : "right"}"/><w:spacing w:after="100"/></w:pPr>${body}</w:p>`;
  };
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body>${lines.map(lineToXml).join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="794" w:right="794" w:bottom="794" w:left="794"/></w:sectPr></w:body></w:document>`;
  const files = [
    { name: "[Content_Types].xml", content: `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>` },
    { name: "_rels/.rels", content: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
    { name: "word/document.xml", content: documentXml },
  ];
  const crc32 = (bytes: Uint8Array) => {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const header = (size: number, fill: (view: DataView) => void) => {
    const bytes = new Uint8Array(size);
    fill(new DataView(bytes.buffer));
    return bytes;
  };
  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.content);
    const crc = crc32(data);
    const local = header(30, (view) => {
      view.setUint32(0, 0x04034b50, true); view.setUint16(4, 20, true); view.setUint16(6, 0x800, true);
      view.setUint16(8, 0, true); view.setUint32(14, crc, true); view.setUint32(18, data.length, true);
      view.setUint32(22, data.length, true); view.setUint16(26, name.length, true);
    });
    chunks.push(local, name, data);
    central.push(header(46, (view) => {
      view.setUint32(0, 0x02014b50, true); view.setUint16(4, 20, true); view.setUint16(6, 20, true);
      view.setUint16(8, 0x800, true); view.setUint16(10, 0, true); view.setUint32(16, crc, true);
      view.setUint32(20, data.length, true); view.setUint32(24, data.length, true); view.setUint16(28, name.length, true);
      view.setUint32(42, offset, true);
    }), name);
    offset += local.length + name.length + data.length;
  }
  const centralSize = central.reduce((total, part) => total + part.length, 0);
  chunks.push(...central, header(22, (view) => {
    view.setUint32(0, 0x06054b50, true); view.setUint16(8, files.length, true); view.setUint16(10, files.length, true);
    view.setUint32(12, centralSize, true); view.setUint32(16, offset, true);
  }));
  return new Blob(chunks as BlobPart[], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
const questionSourceCodes = ["GACH", "OTHER_BOOK"];
const gradeLabels: Record<string, string> = {
  SEVENTH: "هفتم",
  EIGHTH: "هشتم",
  NINTH: "نهم",
  TENTH: "دهم",
  ELEVENTH: "یازدهم",
  TWELFTH: "دوازدهم",
};
const sourceLabels: Record<string, string> = {
  KONKUR: "کنکور",
  FINAL_EXAM: "امتحان نهایی",
  TEXTBOOK: "امتحان نهایی",
  EXAM: "امتحان نهایی",
  TEACHER_QUIZ: "کوییز معلم در میان‌سال",
};

export function FilterForm({
  value,
  onChange,
  courses,
  coursesLoading,
  showTags = true,
}: {
  value: Filter;
  onChange: (value: Filter) => void;
  courses: CourseOption[];
  coursesLoading: boolean;
  showTags?: boolean;
}) {
  const t = useT();
  const [tagDraft, setTagDraft] = useState("");
  const [topicData, setTopicData] = useState<{ course: string; options: CourseOption[] } | null>(null);
  useEffect(() => {
    const courseCode = value.courseSubject;
    if (!courseCode) return;
    let active = true;
    getTopicOptions(courseCode)
      .then((items) => {
        if (active) setTopicData({ course: courseCode, options: items });
      })
      .catch(() => {
        if (active) setTopicData({ course: courseCode, options: [] });
      });
    return () => {
      active = false;
    };
  }, [value.courseSubject]);
  const topics = topicData && topicData.course === value.courseSubject ? topicData.options : [];
  const topicsLoading = !!value.courseSubject && !(topicData && topicData.course === value.courseSubject);
  const difficultyMin = Math.min(100, Math.max(1, value.minDifficulty ?? 1));
  const difficultyMax = Math.min(100, Math.max(difficultyMin, value.maxDifficulty ?? 100));
  const yearMin = Math.min(MAX_QUESTION_YEAR, Math.max(MIN_QUESTION_YEAR, value.minYear ?? MIN_QUESTION_YEAR));
  const yearMax = Math.min(MAX_QUESTION_YEAR, Math.max(yearMin, value.maxYear ?? MAX_QUESTION_YEAR));
  const difficultyRangeStyle = {
    "--range-start": `${((difficultyMin - 1) / 99) * 100}%`,
    "--range-end": `${((difficultyMax - 1) / 99) * 100}%`,
  } as React.CSSProperties;
  const yearRangeStyle = {
    "--range-start": `${((yearMin - MIN_QUESTION_YEAR) / (MAX_QUESTION_YEAR - MIN_QUESTION_YEAR)) * 100}%`,
    "--range-end": `${((yearMax - MIN_QUESTION_YEAR) / (MAX_QUESTION_YEAR - MIN_QUESTION_YEAR)) * 100}%`,
  } as React.CSSProperties;
  const set = (key: keyof Filter, next: unknown) =>
    onChange({ ...value, [key]: next || undefined });
  const addTags = (raw: string) => {
    const additions = raw.split(/[\s,]+/).map((tag) => tag.trim()).filter(Boolean);
    if (!additions.length) return;
    set("tags", [...new Set([...(value.tags ?? []), ...additions])]);
    setTagDraft("");
  };
  // const field = (key: keyof Filter, label: string, type = "text", placeholder?: string) => (
  //   <label className="qb-field" key={key}>
  //     <span>{label}</span>
  //     <input
  //       type={type}
  //       placeholder={placeholder}
  //       value={String(value[key] ?? "")}
  //       onChange={(event) =>
  //         set(
  //           key,
  //           type === "number"
  //             ? event.target.value
  //               ? Number(event.target.value)
  //               : undefined
  //             : event.target.value,
  //         )
  //       }
  //     />
  //   </label>
  // );
  const multi = (
    key: "types" | "sourceTypes",
    label: string,
    options: string[],
    labels: Record<string, string>,
  ) => (
    <fieldset className="qb-choice qb-filter-multi qb-filter-source-type">
      <legend>{label}</legend>
      <div className="qb-choice-list">
        {options.map((option) => (
          <label key={option}>
            <input
              type="checkbox"
              checked={(value[key] ?? []).includes(option)}
              onChange={(event) =>
                set(
                  key,
                  event.target.checked
                    ? [...(value[key] ?? []), option]
                    : (value[key] ?? []).filter((item) => item !== option),
                )
              }
            />
            {labels[option]}
          </label>
        ))}
      </div>
    </fieldset>
  );
  const questionTypeSelect = (
    <label className="qb-field qb-code-field qb-filter-multi qb-filter-types">
      <span>{t("questionBank.questionType")}</span>
    <Autocomplete
      multiple
      options={questionTypes}
      value={value.types ?? []}
      onChange={(_, selected) => set("types", selected)}
      getOptionLabel={(option) => ({ DESCRIPTIVE: t("questionBank.type.descriptive"), MULTIPLE_CHOICE: t("questionBank.type.multipleChoice"), FILL_IN_BLANK: t("questionBank.type.fillBlank"), TRUE_FALSE: t("questionBank.type.trueFalse"), MATCHING: t("questionBank.type.matching"), SHORT_ANSWER: t("questionBank.type.shortAnswer") })[option] ?? option}
      isOptionEqualToValue={(option, selected) => option === selected}
      size="small"
      className="qb-type-select"
      slotProps={{
        paper: {
          sx: {
            bgcolor: "var(--surface)",
            color: "var(--navy)",
            border: "1px solid var(--line)",
          },
        },
        popper: {
          sx: {
            "& .MuiAutocomplete-option": { color: "var(--navy)" },
            "& .MuiAutocomplete-option[aria-selected='true']": {
              bgcolor: "var(--teal-soft)",
            },
          },
        },
      }}
      renderInput={(params) => (
        <TextField {...params} placeholder={t("questionBank.chooseQuestionType")} />
      )}
      noOptionsText={t("questionBank.noOptions")}
    />
    </label>
  );
  const sourceSelect = (
    <label className="qb-field qb-code-field qb-filter-multi qb-filter-question-source">
      <span>{t("questionBank.questionSource")}</span>
      <Autocomplete
        multiple
        options={questionSourceCodes}
        value={(value.questionSources ?? []).filter((item) => questionSourceCodes.includes(item))}
        onChange={(_, selected) => set("questionSources", selected)}
        size="small"
        className="qb-type-select"
        renderInput={(params) => (
          <TextField {...params} placeholder={t("questionBank.chooseCodes")} />
        )}
        noOptionsText={t("questionBank.noOptions")}
      />
    </label>
  );
  const topicSelect = (
    <label className="qb-field qb-code-field qb-filter-multi qb-filter-topic">
      <span>{t("questionBank.topic")}</span>
      <Autocomplete
        multiple
        disabled={!value.courseSubject || topicsLoading}
        options={topics.map((item) => item.code)}
        value={(value.topic ?? []).filter((code) => topics.some((item) => item.code === code))}
        onChange={(_, selected) => set("topic", selected)}
        getOptionLabel={(code) => {
          const topic = topics.find((item) => item.code === code);
          return topic ? (topic.faTitle || topic.enTitle || topic.code) : code;
        }}
        isOptionEqualToValue={(option, selected) => option === selected}
        size="small"
        className="qb-type-select"
        renderInput={(params) => (
          <TextField
            {...params}
            placeholder={
              !value.courseSubject
                ? t("questionBank.selectCourseFirst")
                : topicsLoading
                  ? t("questionBank.loadingTopics")
                  : t("questionBank.chooseCodes")
            }
          />
        )}
        noOptionsText={t("questionBank.noOptions")}
      />
    </label>
  );
  return (
    <div className={`qb-grid qb-filter-form ${showTags ? "qb-filter-form--with-tags" : "qb-filter-form--common"}`} dir="rtl">
      {/* {field("keyword", t("questionBank.searchKeyword"))}
      {field("title", t("questionBank.questionTitle"))}
      {field("content", t("questionBank.questionText"))} */}
      <label className="qb-field qb-filter-course">
        <span>{t("questionBank.course")}</span>
        <select
          value={value.courseSubject ?? ""}
          disabled={coursesLoading}
          onChange={(event) =>
            onChange({
              ...value,
              courseSubject: event.target.value || undefined,
              topic: undefined,
            })
          }
        >
          <option value="">
            {coursesLoading ? t("questionBank.loadingCourses") : t("questionBank.allCourses")}
          </option>
          {courses.map((course) => (
            <option key={course.id} value={course.code}>
              {course.faTitle || course.enTitle || course.code}
            </option>
          ))}
        </select>
      </label>
      {topicSelect}
      {sourceSelect}
      <label className="qb-field qb-filter-grade">
        <span>{t("questionBank.grade")}</span>
        <select
          value={value.grade ?? ""}
          onChange={(event) => set("grade", event.target.value)}
        >
          <option value="">{t("questionBank.allGrades")}</option>
          {grades.map((item) => (
            <option key={item} value={item}>
              {gradeLabels[item]}
            </option>
          ))}
        </select>
      </label>
      <section className="qb-difficulty qb-filter-difficulty" aria-label={`${t("questionBank.minDifficulty")} / ${t("questionBank.maxDifficulty")}`}>
        <div className="qb-difficulty-heading">
          <div>
            <span className="qb-difficulty-kicker">{t("questionBank.difficultyRange")}</span>
            <strong>{t("questionBank.minDifficulty")} – {t("questionBank.maxDifficulty")}</strong>
          </div>
          <span className="qb-difficulty-range-value">{difficultyMin}<i>—</i>{difficultyMax}</span>
        </div>
        <div className="qb-range-control" style={difficultyRangeStyle}>
          <div className="qb-range-track"><span /></div>
          <input
            aria-label={t("questionBank.minDifficulty")}
            type="range"
            min="1"
            max="100"
            value={difficultyMin}
            onChange={(event) => {
              const next = Math.min(Number(event.target.value), difficultyMax);
              onChange({ ...value, minDifficulty: next });
            }}
          />
          <input
            aria-label={t("questionBank.maxDifficulty")}
            type="range"
            min="1"
            max="100"
            value={difficultyMax}
            onChange={(event) => {
              const next = Math.max(Number(event.target.value), difficultyMin);
              onChange({ ...value, maxDifficulty: next });
            }}
          />
        </div>
        <div className="qb-difficulty-scale"><span>1</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
        <div className="qb-difficulty-values">
          <label><span>{t("questionBank.minDifficulty")}</span><input aria-label={t("questionBank.minDifficulty")} type="number" min="1" max={difficultyMax} value={difficultyMin} onChange={(event) => { const next = Math.min(difficultyMax, Math.max(1, Number(event.target.value) || 1)); onChange({ ...value, minDifficulty: next }); }} /></label>
          <label><span>{t("questionBank.maxDifficulty")}</span><input aria-label={t("questionBank.maxDifficulty")} type="number" min={difficultyMin} max="100" value={difficultyMax} onChange={(event) => { const next = Math.min(100, Math.max(difficultyMin, Number(event.target.value) || difficultyMin)); onChange({ ...value, maxDifficulty: next }); }} /></label>
        </div>
      </section>
      <section className="qb-difficulty qb-year-range qb-filter-year" aria-label={`${t("questionBank.fromYear")} / ${t("questionBank.toYear")}`}>
        <div className="qb-difficulty-heading">
          <div>
            <span className="qb-difficulty-kicker">{t("questionBank.yearRangeHint")} · {MIN_QUESTION_YEAR}–{MAX_QUESTION_YEAR}</span>
            <strong>{t("questionBank.fromYear")} – {t("questionBank.toYear")}</strong>
          </div>
          <span className="qb-difficulty-range-value">{yearMin}<i>—</i>{yearMax}</span>
        </div>
        <div className="qb-range-control" style={yearRangeStyle}>
          <div className="qb-range-track"><span /></div>
          <input
            aria-label={t("questionBank.fromYear")}
            type="range"
            min={MIN_QUESTION_YEAR}
            max={MAX_QUESTION_YEAR}
            value={yearMin}
            onChange={(event) => {
              const next = Math.min(Number(event.target.value), yearMax);
              onChange({ ...value, minYear: next });
            }}
          />
          <input
            aria-label={t("questionBank.toYear")}
            type="range"
            min={MIN_QUESTION_YEAR}
            max={MAX_QUESTION_YEAR}
            value={yearMax}
            onChange={(event) => {
              const next = Math.max(Number(event.target.value), yearMin);
              onChange({ ...value, maxYear: next });
            }}
          />
        </div>
        <div className="qb-difficulty-scale"><span>{MIN_QUESTION_YEAR}</span><span>{Math.round(MIN_QUESTION_YEAR + (MAX_QUESTION_YEAR - MIN_QUESTION_YEAR) / 4)}</span><span>{Math.round(MIN_QUESTION_YEAR + (MAX_QUESTION_YEAR - MIN_QUESTION_YEAR) / 2)}</span><span>{Math.round(MIN_QUESTION_YEAR + (MAX_QUESTION_YEAR - MIN_QUESTION_YEAR) * 3 / 4)}</span><span>{MAX_QUESTION_YEAR}</span></div>
        <div className="qb-difficulty-values">
          <label><span>{t("questionBank.fromYear")}</span><input type="number" min={MIN_QUESTION_YEAR} max={yearMax} value={yearMin} onChange={(event) => { const next = Math.min(yearMax, Math.max(MIN_QUESTION_YEAR, Number(event.target.value) || MIN_QUESTION_YEAR)); onChange({ ...value, minYear: next, maxYear: Math.max(next, value.maxYear ?? MAX_QUESTION_YEAR) }); }} /></label>
          <label><span>{t("questionBank.toYear")}</span><input type="number" min={yearMin} max={MAX_QUESTION_YEAR} value={yearMax} onChange={(event) => { const next = Math.min(MAX_QUESTION_YEAR, Math.max(yearMin, Number(event.target.value) || yearMin)); onChange({ ...value, minYear: Math.min(value.minYear ?? MIN_QUESTION_YEAR, next), maxYear: next }); }} /></label>
        </div>
      </section>
      {questionTypeSelect}
      {multi("sourceTypes", t("questionBank.sourceType"), sourceTypes, sourceLabels)}
      {showTags && <label className="qb-field qb-filter-tags">
        <span>{t("questionBank.tags")}</span>
        <div className="qb-tag-input">
          {(value.tags ?? []).map((tag) => (
            <span className="qb-tag" key={tag}>
              {tag}
              <button
                type="button"
                aria-label={`${tag} ×`}
                onClick={() => set("tags", (value.tags ?? []).filter((item) => item !== tag))}
              >
                ×
              </button>
            </span>
          ))}
          <input
            value={tagDraft}
            onChange={(event) => setTagDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === " " || event.key === "Enter" || event.key === ",") {
                event.preventDefault();
                addTags(tagDraft);
              }
              if (event.key === "Backspace" && !tagDraft && value.tags?.length) {
                set("tags", value.tags.slice(0, -1));
              }
            }}
            placeholder={t("questionBank.commaSeparated")}
          />
        </div>
      </label>}
      {showTags && <label className="qb-check qb-filter-match">
        <input
          type="checkbox"
          checked={value.matchAllTags ?? false}
          onChange={(event) => set("matchAllTags", event.target.checked)}
        />
        {t("questionBank.matchAllTags")}
      </label>}
    </div>
  );
}

export default function QuestionBank() {
  const t = useT();
  const cookie = useQuestionFilterCookie();
  const [common, setCommon] = useState<Filter>(
    cookie.saved?.commonFilter ?? {},
  );
  const [slices, setSlices] = useState<Slice[]>(
    cookie.saved?.slices ?? [{ label: "برش ۱", filter: {}, count: 5 }],
  );
  const [allowPartial, setAllowPartial] = useState(
    cookie.saved?.allowPartial ?? false,
  );
  const [excludeIds, setExcludeIds] = useState("");
  const [validation, setValidation] = useState<string[]>([]);
  const [copiedQuestionId, setCopiedQuestionId] = useState<string | null>(null);
  const bank = useQuestionBank();
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [coursesLoading, setCoursesLoading] = useState(true);
  const [coursesError, setCoursesError] = useState(false);
  useEffect(() => {
    let active = true;
    getCourseOptions()
      .then((items) => {
        if (active) setCourses(items);
      })
      .catch(() => {
        if (active) setCoursesError(true);
      })
      .finally(() => {
        if (active) setCoursesLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const updateSlice = (index: number, next: Slice) =>
    setSlices((current) =>
      current.map((slice, i) => (i === index ? next : slice)),
    );

  const submit = () => {
    const errors: string[] = [];
    if (slices.length < 1 || slices.length > 20)
      errors.push("تعداد برش‌ها باید بین 1 و 20 باشد");
    let total = 0;
    slices.forEach((slice) => {
      total += slice.count;
      if (slice.count < 1 || slice.count > 100)
        errors.push(`count برش «${slice.label}» باید بین 1 و 100 باشد`);
      if (slice.sortBy && !sortFields.includes(slice.sortBy))
        errors.push(`sortBy نامعتبر در برش «${slice.label}»`);
      if (slice.sortDir && !["asc", "desc"].includes(slice.sortDir))
        errors.push(`sortDir نامعتبر در برش «${slice.label}»`);
      for (const filter of [common, slice.filter]) {
        if ((filter.minDifficulty ?? 0) > (filter.maxDifficulty ?? Infinity))
          errors.push("بازه سختی نامعتبر است (حداقل بیشتر از حداکثر)");
        if ((filter.minYear ?? 0) > (filter.maxYear ?? Infinity))
          errors.push("بازه سال نامعتبر است (از سال بیشتر از تا سال)");
      }
    });
    if (total > 100) errors.push("جمع سوال‌ها بیش از 100 است");
    const excluded = excludeIds
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);
    if (excluded.length > 1000) errors.push("excludeIds بیش از 1000 مورد است");
    setValidation(errors);
    if (errors.length) return;
    cookie.save({ commonFilter: common, slices, allowPartial });
    void bank.search({
      commonFilter: common,
      slices,
      allowPartial,
      excludeIds: excluded,
    });
  };

  const clear = () => {
    setCommon({});
    setSlices([{ label: "برش ۱", filter: {}, count: 5 }]);
    setAllowPartial(false);
    setExcludeIds("");
    setValidation([]);
    cookie.clear();
  };
  const copyQuestionId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
    } catch {
      const input = document.createElement("textarea");
      input.value = id;
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      input.remove();
    }
    setCopiedQuestionId(id);
    window.setTimeout(() => setCopiedQuestionId((current) => current === id ? null : current), 1400);
  };
  const displayGrade: Record<string, string> = {
    SEVENTH: t("questionBank.grade.seventh"), EIGHTH: t("questionBank.grade.eighth"),
    NINTH: t("questionBank.grade.ninth"), TENTH: t("questionBank.grade.tenth"),
    ELEVENTH: t("questionBank.grade.eleventh"), TWELFTH: t("questionBank.grade.twelfth"),
  };
  const displayType: Record<string, string> = {
    DESCRIPTIVE: t("questionBank.type.descriptive"), MULTIPLE_CHOICE: t("questionBank.type.multipleChoice"),
    FILL_IN_BLANK: t("questionBank.type.fillBlank"), TRUE_FALSE: t("questionBank.type.trueFalse"),
    MATCHING: t("questionBank.type.matching"), SHORT_ANSWER: t("questionBank.type.shortAnswer"),
  };
  const displaySource: Record<string, string> = {
    KONKUR: t("questionBank.source.konkur"), FINAL_EXAM: t("questionBank.source.finalExam"),
    TEXTBOOK: t("questionBank.source.textbook"), EXAM: t("questionBank.source.exam"),
    TEACHER_QUIZ: t("questionBank.source.teacherQuiz"),
  };
  const askExportFontSize = () => {
    const raw = window.prompt(t("questionBank.exportFontSize"), "12");
    if (raw === null) return null;
    const size = Number(raw);
    if (!Number.isFinite(size) || size < 8 || size > 24) {
      window.alert(t("questionBank.exportFontSizeError"));
      return null;
    }
    return size;
  };
  const exportToPdf = () => {
    const fontSize = 10;
    const results = Array.from(document.querySelectorAll<HTMLElement>(".qb .qb-results"));
    if (!results.length) return;

    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      window.alert(t("questionBank.popupBlocked"));
      return;
    }

    const escapeHtml = (text: string) =>
      text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;");
    const stylesheets = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
      .map((link) => `<link rel="stylesheet" href="${escapeHtml(link.href)}">`)
      .join("");
    const inlineStyles = Array.from(document.head.querySelectorAll("style"))
      .map((style) => style.outerHTML)
      .join("");
    const resultMarkup = results.map((result) => {
      const copy = result.cloneNode(true) as HTMLElement;
      copy.querySelectorAll(".qb-question-id").forEach((id) => id.remove());
      return copy.outerHTML;
    }).join("");
    const printScript = `
      window.addEventListener("load", async () => {
        try {
          await document.fonts.ready;
          await Promise.all(Array.from(document.images).map((image) => image.decode().catch(() => undefined)));
        } finally {
          window.addEventListener("afterprint", () => window.close(), { once: true });
          window.focus();
          window.print();
        }
      }, { once: true });
    `;

    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
      <html lang="${escapeHtml(document.documentElement.lang || "fa")}">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <base href="${escapeHtml(window.location.origin)}/">
          <title>${escapeHtml(t("questionBank.title"))}</title>
          ${stylesheets}${inlineStyles}
          <style>
            @page { size: A4; margin: 8mm; }
            html, body { height: auto !important; min-height: 0 !important; overflow: visible !important; background: #fff !important; }
            body { margin: 0; color: #17212b; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .qb-print-root { width: 100%; height: auto; max-width: 980px; overflow: visible; padding: 0; margin: 0 auto; color: #17212b; }
            .qb-print-root > h1 { margin: 0 0 8px; font-size: 16px; }
            .qb-print-root .qb-results { margin: 0 0 3px; break-inside: auto; }
            .qb-print-root .qb-results > h3 { margin: 5px 0 4px; padding-bottom: 3px; break-after: avoid; }
            .qb-print-root .qb-question, .qb-print-root .qb-question .md-message { font-size: ${fontSize}pt; }
            .qb-print-root .qb-question { box-sizing: border-box; break-inside: auto; page-break-inside: auto; box-shadow: none; background: #fff; margin: 3px 0; padding: 6px 8px; border-radius: 6px; }
            .qb-print-root .qb-question h4 { margin: 0 0 4px; font-size: 10.5pt; }
            .qb-print-root .qb-question-id button { display: none; }
            .qb-print-root .qb-question p { margin: 0.15em 0; line-height: 1.3; }
            .qb-print-root .qb-options { gap: 3px; margin: 4px 0; padding-inline-start: 18px; }
            .qb-print-root .qb-options li { padding: 4px 7px; line-height: 1.3; }
            .qb-print-root .qb-question footer { gap: 4px; margin-top: 6px; }
            .qb-print-root .qb-question footer span { padding: 2px 6px; font-size: 9pt; }
            .qb-print-root .qb-image { max-width: 100%; max-height: 240px; margin: 5px 0; }
            .qb-print-root .katex-display { max-width: 100%; overflow: visible !important; }
            @media print { .qb-print-root { width: 100%; } }
          </style>
        </head>
        <body>
          <main class="qb qb-print-root" dir="rtl">
            <h1>${escapeHtml(t("questionBank.title"))}</h1>
            ${resultMarkup}
          </main>
          <script>${printScript}</script>
        </body>
      </html>`);
    printWindow.document.close();
  };
  const exportToDocx = () => {
    const fontSize = askExportFontSize();
    if (fontSize === null) return;
    const results = Array.from(document.querySelectorAll<HTMLElement>(".qb .qb-results"));
    if (!results.length) return;
    const lines = [t("questionBank.title")];
    const textWithLatex = (element: HTMLElement) => {
      const clone = element.cloneNode(true) as HTMLElement;
      clone.querySelectorAll("button").forEach((button) => button.remove());
      clone.querySelectorAll(".katex").forEach((math) => {
        const tex = math.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
        if (tex) math.replaceWith(document.createTextNode(math.closest(".katex-display") ? `$$${tex}$$` : `$${tex}$`));
      });
      return (clone.innerText || clone.textContent || "").replace(/[ \t]+/g, " ").trim();
    };
    for (const result of results) {
      const heading = result.querySelector<HTMLElement>(":scope > h3")?.innerText.trim();
      if (heading) lines.push(heading);
      for (const question of Array.from(result.querySelectorAll<HTMLElement>(":scope > .qb-question"))) {
        const title = question.querySelector<HTMLElement>("h4")?.innerText.trim();
        if (title) lines.push(title);
        question.querySelectorAll<HTMLElement>(".md-message").forEach((content) => {
          const text = textWithLatex(content);
          if (text) lines.push(...text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean));
        });
        question.querySelectorAll<HTMLElement>(".qb-options > li").forEach((option, index) => {
          const text = textWithLatex(option);
          if (text) lines.push(`${index + 1}. ${text}`);
        });
        const metadata = Array.from(question.querySelectorAll<HTMLElement>("footer span")).map((item) => item.innerText.trim()).filter(Boolean);
        if (metadata.length) lines.push(metadata.join(" · "));
        lines.push("");
      }
    }
    const blob = makeDocxBlob(lines, fontSize);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "question-bank.docx";
    link.click();
    URL.revokeObjectURL(url);
  };
  const exportActions = [
    { id: "pdf", label: t("questionBank.exportPdf"), onSelect: exportToPdf },
    { id: "docx", label: t("questionBank.exportDocx"), onSelect: exportToDocx },
  ];
  return (
    <div className="qb" dir="rtl">
      <header className="qb-header">
        <div>
          <span className="qb-eyebrow">{t("questionBank.eyebrow")}</span>
          <h2>{t("questionBank.title")}</h2>
          <p>{t("questionBank.description")}</p>
        </div>
      </header>
      <section className="qb-panel">
        <div className="qb-section-title">
          <div>
            <h3>{t("questionBank.common")}</h3>
            <p>{t("questionBank.commonHelp")}</p>
          </div>
        </div>
        {coursesError && (
          <p className="qb-course-error" role="alert">
            {t("questionBank.coursesError")}
          </p>
        )}
        <FilterForm
          value={common}
          onChange={setCommon}
          courses={courses}
          coursesLoading={coursesLoading}
          showTags={false}
        />
      </section>
      <section className="qb-panel">
        <div className="qb-section-title">
          <div>
            <h3>{t("questionBank.slices")}</h3>
            <p>{t("questionBank.sliceHelp")}</p>
          </div>
          <button
            className="qb-button qb-button--light"
            disabled={slices.length >= 20}
            onClick={() =>
              setSlices((current) => [
                ...current,
                { label: `برش ${current.length + 1}`, filter: {}, count: 1 },
              ])
            }
          >
            {t("questionBank.addSlice")}
          </button>
        </div>
        <div className="qb-slices">
          {slices.map((slice, index) => (
            <details className="qb-slice" key={index}>
              <summary className="qb-slice-summary">
                <span className="qb-number">{index + 1}</span>
                <span className="qb-slice-label">{slice.label || `برش ${index + 1}`}</span>
                <span className="qb-slice-arrow" aria-hidden="true" />
              </summary>
              <div className="qb-slice-body">
              <div className="qb-slice-head">
                <input
                  aria-label="نام برش"
                  value={slice.label}
                  onChange={(event) =>
                    updateSlice(index, { ...slice, label: event.target.value })
                  }
                />
                <button
                  className="qb-remove"
                  disabled={slices.length === 1}
                  onClick={() =>
                    setSlices((current) =>
                      current.filter((_, i) => i !== index),
                    )
                  }
                >
                  {t("questionBank.remove")}
                </button>
              </div>
              <div className="qb-grid qb-slice-options">
                <label className="qb-field">
                  <span>{t("questionBank.count")}</span>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={slice.count}
                    onChange={(event) =>
                      updateSlice(index, {
                        ...slice,
                        count: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <label className="qb-field">
                  <span>{t("questionBank.sortBy")}</span>
                  <select
                    value={slice.sortBy ?? ""}
                    onChange={(event) =>
                      updateSlice(index, {
                        ...slice,
                        sortBy: event.target.value || undefined,
                      })
                    }
                  >
                    <option value="">{t("questionBank.random")}</option>
                    {sortFields.map((field) => (
                      <option key={field}>{field}</option>
                    ))}
                  </select>
                </label>
                <label className="qb-field">
                  <span>{t("questionBank.sortDirection")}</span>
                  <select
                    value={slice.sortDir ?? "desc"}
                    onChange={(event) =>
                      updateSlice(index, {
                        ...slice,
                        sortDir: event.target.value,
                      })
                    }
                  >
                    <option value="asc">{t("questionBank.ascending")}</option>
                    <option value="desc">{t("questionBank.descending")}</option>
                  </select>
                </label>
              </div>
              <details className="qb-advanced">
                <summary>{t("questionBank.sliceFilters")}</summary>
                <FilterForm
                  value={slice.filter}
                  courses={courses}
                  coursesLoading={coursesLoading}
                  onChange={(filter) =>
                    updateSlice(index, { ...slice, filter })
                  }
                />
              </details>
              </div>
            </details>
          ))}
        </div>
      </section>
      <section className="qb-actions">
        {/*
        <label className="qb-check">
          <input
            type="checkbox"
            checked={allowPartial}
            onChange={(event) => setAllowPartial(event.target.checked)}
          />
          {t("questionBank.allowPartial")}
        </label>
        */}
        {/*
        <label className="qb-field qb-exclude">
          <span>{t("questionBank.excludeIds")}</span>
          <input
            value={excludeIds}
            onChange={(event) => setExcludeIds(event.target.value)}
            placeholder="شناسه‌ها"
          />
        </label>
        */}
        <div>
          <button className="qb-button qb-button--light" onClick={clear}>
            {t("questionBank.clear")}
          </button>
          <button
            className="qb-button qb-button--primary"
            disabled={bank.loading}
            onClick={submit}
          >
            {bank.loading ? t("questionBank.loading") : t("questionBank.submit")}
          </button>
        </div>
      </section>
      {validation.length > 0 && (
        <div className="qb-alert" role="alert">
          {validation.map((error) => (
            <p key={error}>{error}</p>
          ))}
        </div>
      )}
      {bank.loading && <div className="qb-state">{t("questionBank.loading")}</div>}
      {bank.error && (
        <div className="qb-alert" role="alert">
          {t("questionBank.loadError")}
        </div>
      )}
      {bank.data?.complete === false && (
        <div className="qb-alert" role="status">
          {bank.data.shortfalls?.join("، ") ||
            "بعضی برش‌ها به تعداد درخواستی نرسیدند."}
        </div>
      )}
      {bank.data?.items?.length === 0 && (
        <div className="qb-state">
          {allowPartial
            ? "سوالی پیدا نشد."
            : "نتیجه‌ای کامل پیدا نشد؛ با غیرفعال بودن پذیرش نتیجه ناقص، پاسخ خالی برگشت."}
        </div>
      )}
      {(bank.data?.items?.length ?? 0) > 0 && (
        <div className="qb-results-toolbar">
          <strong>{t("questionBank.exportResults")}</strong>
          <div className="qb-export-actions">
            {exportActions.map((action) => (
              <button
                className="qb-button qb-button--light"
                key={action.id}
                type="button"
                onClick={action.onSelect}
              >
                {action.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {bank.data?.slices?.map((group, index) => (
        <section className="qb-results" key={index}>
          <h3>{group.label || `برش ${index + 1}`}</h3>
          {group.ids?.map((id) => {
            const question = bank.data?.items?.find((item) => item.id === id);
            const content = question?.content?.replace(/\{([^{}]+)\}/g, (reference, assetId) =>
              question.assets?.some((asset) => asset.id === assetId) ? "" : reference,
            ).trim();
            return (
              question && (
                <article className="qb-question" key={id}>
                  {question.id && <div className="qb-question-id" dir="ltr">
                    <span title={question.id}>{question.id.slice(0, 4)}...</span>
                    <button type="button" onClick={() => void copyQuestionId(question.id!)} aria-label={t("questionBank.copyQuestionId")} title={copiedQuestionId === question.id ? t("questionBank.idCopied") : t("questionBank.copyQuestionId")}>
                      {copiedQuestionId === question.id ? "✓" : t("questionBank.copyShort")}
                    </button>
                  </div>}
                  {question.title?.trim() && <h4>{question.title.trim()}</h4>}
                  {content && <MarkdownMessage content={content} />}
                  {question.assets?.map(
                    (asset, i) =>
                      asset.data && (
                        <img
                          className="qb-image"
                          key={i}
                          alt={t("questionBank.questionImage")}
                          src={`data:${asset.contentType ?? "image/png"};base64,${asset.data}`}
                        />
                      ),
                  )}
                  {Array.isArray(question.options) && (
                    <ol className="qb-options">
                      {question.options.map((option: unknown, i: number) => {
                        if (typeof option === "string" || typeof option === "number") return <li key={i}><MarkdownMessage content={String(option)} /></li>;
                        if (option && typeof option === "object") {
                          const item = option as { value?: unknown };
                          return item.value == null ? null : <li key={i}><MarkdownMessage content={String(item.value)} /></li>;
                        }
                        return null;
                      })}
                    </ol>
                  )}
                  <footer>
                    {[
                      question.courseSubject?.title ??
                        question.courseSubject?.code,
                      question.topic?.title ?? question.topic?.code,
                      question.grade
                        ? (displayGrade[question.grade] ?? question.grade)
                        : "",
                      question.difficulty == null
                        ? ""
                        : t("questionBank.difficultyValue", { value: question.difficulty }),
                      question.type
                        ? (displayType[question.type] ?? question.type)
                        : "",
                      question.sourceType
                        ? (displaySource[question.sourceType] ??
                          question.sourceType)
                        : "",
                      question.year == null ? "" : t("questionBank.yearValue", { value: question.year }),
                      ...(question.tags ?? []),
                    ]
                      .filter(Boolean)
                      .map((tag, i) => (
                        <span key={i}>{tag}</span>
                      ))}
                  </footer>
                </article>
              )
            );
          })}
        </section>
      ))}
    </div>
  );
}
