import React, { useEffect, useState } from "react";
import Autocomplete from "@mui/material/Autocomplete";
import TextField from "@mui/material/TextField";
import { useQuestionBank } from "../hooks/useQuestionBank";
import { useQuestionFilterCookie } from "../hooks/useQuestionFilterCookie";
import type { Filter, Slice } from "./questionBankTypes";
import {
  getCourseOptions,
  type CourseOption,
} from "../services/questionBankApi";
import { useT } from "../i18n/useT";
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
const topicCodes = ["DERIVATIVE", "INTEGRAL", "LIMIT"];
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
}: {
  value: Filter;
  onChange: (value: Filter) => void;
  courses: CourseOption[];
  coursesLoading: boolean;
}) {
  const t = useT();
  const set = (key: keyof Filter, next: unknown) =>
    onChange({ ...value, [key]: next || undefined });
  const field = (key: keyof Filter, label: string, type = "text") => (
    <label className="qb-field" key={key}>
      <span>{label}</span>
      <input
        type={type}
        value={String(value[key] ?? "")}
        onChange={(event) =>
          set(
            key,
            type === "number"
              ? event.target.value
                ? Number(event.target.value)
                : undefined
              : event.target.value,
          )
        }
      />
    </label>
  );
  const multi = (
    key: "types" | "sourceTypes",
    label: string,
    options: string[],
    labels: Record<string, string>,
  ) => (
    <fieldset className="qb-choice">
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
        <TextField {...params} label={t("questionBank.questionType")} placeholder={t("questionBank.chooseQuestionType")} />
      )}
      noOptionsText={t("questionBank.noOptions")}
    />
  );
  const codeSelect = (
    key: "topic" | "questionSources",
    label: string,
    options: string[],
  ) => (
    <Autocomplete
      multiple
      options={options}
      value={(value[key] ?? []).filter((item) => options.includes(item))}
      onChange={(_, selected) => set(key, selected)}
      size="small"
      className="qb-type-select"
      renderInput={(params) => (
        <TextField {...params} label={label} placeholder={t("questionBank.chooseCodes")} />
      )}
      noOptionsText={t("questionBank.noOptions")}
    />
  );
  return (
    <div className="qb-grid" dir="rtl">
      {field("keyword", t("questionBank.searchKeyword"))}
      {field("title", t("questionBank.questionTitle"))}
      {field("content", t("questionBank.questionText"))}
      <label className="qb-field">
        <span>{t("questionBank.course")}</span>
        <select
          value={value.courseSubject ?? ""}
          disabled={coursesLoading}
          onChange={(event) => set("courseSubject", event.target.value)}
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
      {codeSelect("topic", t("questionBank.topic"), topicCodes)}
      {codeSelect("questionSources", t("questionBank.questionSource"), questionSourceCodes)}
      <label className="qb-field">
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
      {field("minDifficulty", t("questionBank.minDifficulty"), "number")}
      {field("maxDifficulty", t("questionBank.maxDifficulty"), "number")}
      {field("minYear", t("questionBank.fromYear"), "number")}
      {field("maxYear", t("questionBank.toYear"), "number")}
      {questionTypeSelect}
      {multi("sourceTypes", t("questionBank.sourceType"), sourceTypes, sourceLabels)}
      <label className="qb-field">
        <span>{t("questionBank.tags")}</span>
        <input
          value={(value.tags ?? []).join(", ")}
          onChange={(event) =>
            set(
              "tags",
              event.target.value
                .split(",")
                .map((item) => item.trim())
                .filter(Boolean),
            )
          }
          placeholder={t("questionBank.commaSeparated")}
        />
      </label>
      <label className="qb-check">
        <input
          type="checkbox"
          checked={value.matchAllTags ?? false}
          onChange={(event) => set("matchAllTags", event.target.checked)}
        />
        {t("questionBank.matchAllTags")}
      </label>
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
            <article className="qb-slice" key={index}>
              <div className="qb-slice-head">
                <span className="qb-number">{index + 1}</span>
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
            </article>
          ))}
        </div>
      </section>
      <section className="qb-actions">
        <label className="qb-check">
          <input
            type="checkbox"
            checked={allowPartial}
            onChange={(event) => setAllowPartial(event.target.checked)}
          />
          {t("questionBank.allowPartial")}
        </label>
        <label className="qb-field qb-exclude">
          <span>{t("questionBank.excludeIds")}</span>
          <input
            value={excludeIds}
            onChange={(event) => setExcludeIds(event.target.value)}
            placeholder="شناسه‌ها"
          />
        </label>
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
      {bank.data?.slices?.map((group, index) => (
        <section className="qb-results" key={index}>
          <h3>{group.label || `برش ${index + 1}`}</h3>
          {group.ids?.map((id) => {
            const question = bank.data?.items?.find((item) => item.id === id);
            return (
              question && (
                <article className="qb-question" key={id}>
                  <h4>{question.title?.trim() || t("questionBank.noTitle")}</h4>
                  <p>
                    {question.content || t("questionBank.noContent")}
                  </p>
                  {Array.isArray(question.options) && (
                    <ol className="qb-options">
                      {question.options.map((option: unknown, i: number) => {
                        if (typeof option === "string" || typeof option === "number") return <li key={i}>{option}</li>;
                        if (option && typeof option === "object") {
                          const item = option as { key?: unknown; value?: unknown };
                          return <li key={i}>{item.key != null && <span className="qb-option-key">{String(item.key)}</span>}<span>{item.value == null ? "—" : String(item.value)}</span></li>;
                        }
                        return null;
                      })}
                    </ol>
                  )}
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
