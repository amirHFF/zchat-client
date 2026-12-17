# جستجوی پیشرفته سوال (Question Advanced Search)

سند راهنمای استفاده از endpoint `POST /questions/advanced-search`.

---

## ۱. این سرویس چه کاری می‌کند؟

جستجوی معمولی (`GET /questions/search`) یک لیست صفحه‌بندی‌شده برمی‌گرداند. جستجوی پیشرفته به‌جای آن **یک «مجموعه سوال» (question set)** می‌سازد؛ یعنی مجموعه‌ای از سوال‌ها که شما آن را به چند **برش (Slice)** تقسیم می‌کنید و برای هر برش جداگانه می‌گویید:

- کدام سوال‌ها را می‌خواهم (فیلتر)
- چند تا می‌خواهم (count)
- با چه ترتیبی (sortBy / sortDir)

مثال: «۲۰ سوال از درس عربی پایه دهم؛ ۱۰ تای اول تشریحی از امتحانات نهایی ۱۴۰۰ به بعد با سختی صعودی، ۱۰ تای دوم تستی که ۵ تایش از کتاب گاج و ۵ تایش از کتاب دیگر باشد.»

---

## ۲. مشخصات endpoint

| مورد | مقدار |
|---|---|
| متد | `POST` |
| مسیر | `/questions/advanced-search` |
| پورت پیش‌فرض | `8090` |
| Content-Type | `application/json` |
| احراز هویت | مطابق بقیه endpointها (`Authorization: Bearer ...`) |

اگر `Authorization` را نفرستید و امنیت فعال باشد، پاسخ 401 برمی‌گردد. برای تست محلی در حالت `orchestrator.mode=develop` ببینید امنیت روی این مسیر باز است یا نه.

---

## ۳. ساختار کلی درخواست

```json
{
  "commonFilter": { ... },
  "slices": [ { ... }, { ... } ],
  "allowPartial": true,
  "excludeIds": []
}
```

| فیلد | نوع | اجباری | توضیح |
|---|---|---|---|
| `commonFilter` | object (Filter) | خیر | فیلتری که به **همه** برش‌ها اعمال می‌شود. |
| `slices` | آرایه‌ای از Slice | **بله** | حداقل ۱ و حداکثر ۲۰ برش. |
| `allowPartial` | boolean | خیر | پیش‌فرض `false`. اگر `false` و برشی کم بیاید، کل پاسخ خالی برمی‌گردد. |
| `excludeIds` | آرایه رشته | خیر | شناسه سوال‌هایی که در هیچ برشی نباید بیایند (حداکثر ۱۰۰۰). |

---

## ۴. فیلدهای `Filter`

هم `commonFilter` و هم `filter` هر برش از این ساختار استفاده می‌کنند. همه فیلدها اختیاری‌اند؛ فیلدهای `null` یا خالی نادیده گرفته می‌شوند.

| فیلد | نوع | توضیح | فیلد مونگو |
|---|---|---|---|
| `keyword` | string | جستجوی متنی در عنوان، متن، مبحث و درس (regex، غیرحساس به حروف) | `title`, `text`, `topic.code`, `course_subject.code` |
| `title` | string | جستجوی زیررشته در عنوان سوال | `title` |
| `content` | string | جستجوی زیررشته در متن سوال | `text` |
| `topic` | string[] | کد مبحث‌ها (یکی از آن‌ها کافی است) | `topic.code` |
| `courseSubject` | string | کد درس | `course_subject.code` |
| `grade` | enum | پایه تحصیلی | `grade` |
| `sourceTypes` | enum[] | نوع منبع سوال | `source_type` |
| `questionSources` | string[] | منبع/کتاب سوال (کد کتاب) | `question_source.code` |
| `types` | enum[] | نوع سوال | `type` |
| `minDifficulty` | int | حداقل سختی | `difficulty` |
| `maxDifficulty` | int | حداکثر سختی | `difficulty` |
| `minYear` | int | از سال (شامل خود سال) | `year` |
| `maxYear` | int | تا سال (شامل خود سال) | `year` |
| `tags` | string[] | برچسب‌ها | `tags` |
| `matchAllTags` | boolean | `true`: همه برچسب‌ها با هم (AND)، `false`/خالی: هرکدام (OR) | `tags` |

### مقادیر مجاز enumها

**`grade`** (`GradeEnum`):
`SEVENTH` (هفتم) · `EIGHTH` (هشتم) · `NINTH` (نهم) · `TENTH` (دهم) · `ELEVENTH` (یازدهم) · `TWELFTH` (دوازدهم)

**`types`** (`QuestionType`):
`DESCRIPTIVE` (تشریحی) · `MULTIPLE_CHOICE` (چندگزینه‌ای/تستی) · `FILL_IN_BLANK` (جاخالی) · `TRUE_FALSE` (صحیح-غلط) · `MATCHING` (جورکردنی) · `SHORT_ANSWER` (پاسخ کوتاه)

**`sourceTypes`** (`SourceType`):
`KONKUR` (کنکور) · `FINAL_EXAM` (امتحان نهایی) · `TEXTBOOK` · `EXAM` · `TEACHER_QUIZ` (کوییز معلم)

> `courseSubject`، `topic` و `questionSources` کد (`code`) هستند، نه عنوان فارسی. مقدار واقعی را باید از داده‌های خودتان بردارید.

---

## ۵. ساختار `Slice`

```json
{
  "label": "تشریحی نهایی ۱۴۰۰ به بعد",
  "filter": { ... },
  "count": 10,
  "sortBy": "difficulty",
  "sortDir": "asc"
}
```

| فیلد | نوع | اجباری | توضیح |
|---|---|---|---|
| `label` | string | توصیه‌شده | نام برش. در `shortfalls` و `slices[].label` برگردانده می‌شود. |
| `filter` | Filter | خیر | فیلتر مخصوص همین برش (با `commonFilter` AND می‌شود). |
| `count` | int | **بله** | تعداد سوال این برش، بین ۱ و ۱۰۰. |
| `sortBy` | string | خیر | `difficulty` · `year` · `createdAt` · `title`. خالی = انتخاب تصادفی. |
| `sortDir` | string | خیر | `asc` یا `desc` (پیش‌فرض `desc`). فقط وقتی `sortBy` داده شده معنی دارد. |

### نکته مهم درباره `count` و مرتب‌سازی

- اگر `sortBy` بدهید: سوال‌های **مرتب‌شده** برگردانده می‌شوند (مثلاً ۱۰ سخت‌ترین یا ۱۰ آسان‌ترین) و ترتیب برش‌ها هم حفظ می‌شود.
- اگر `sortBy` ندهید: از `$sample` استفاده می‌شود، سوال‌ها تصادفی انتخاب می‌شوند و لیست نهایی `items` هم shuffle می‌شود. هر بار نتیجه متفاوت است.

> در حالتی که shuffle انجام می‌شود، ترتیب `items` با ترتیب `slices[].ids` یکی نیست. `ids` همیشه گزارش دقیق انتخاب هر برش است.

---

## ۶. ساختار پاسخ

```json
{
  "complete": true,
  "requested": 20,
  "returned": 20,
  "shortfalls": [],
  "items": [
    {
      "id": "65f...",
      "title": "عنوان سوال",
      "content": "متن کامل سوال ...",
      "options": null,
      "assets": [
        {
          "id": "65f...",
          "name": "question-1",
          "size": 18422,
          "format": "png",
          "contentType": "image/png",
          "width": 800,
          "height": 600,
          "data": "iVBORw0KGgoAAAANSUhEUg..."
        }
      ],
      "courseSubject": { "code": "ARABIC", "title": "عربی" },
      "grade": "TENTH",
      "topic": { "code": "GRAMMAR", "title": "قواعد" },
      "difficulty": 3,
      "type": "DESCRIPTIVE",
      "sourceType": "FINAL_EXAM",
      "year": 1402,
      "tags": ["قواعد", "نهایی"]
    }
  ],
  "slices": [
    {
      "index": 0,
      "label": "تشریحی نهایی ۱۴۰۰ به بعد",
      "requested": 10,
      "selected": 10,
      "ids": ["65f...", "65f..."]
    }
  ]
}
```

| فیلد | توضیح |
|---|---|
| `complete` | آیا همه برش‌ها به تعداد درخواستی رسیدند. |
| `requested` | جمع `count` همه برش‌ها. |
| `returned` | تعداد سوال‌های واقعی برگشته. |
| `shortfalls` | متن فارسی کمبود هر برش که ناقص مانده. |
| `items` | سوال‌های انتخاب‌شده، به ترتیب برش‌ها و داخل هر برش طبق `sortBy`. |
| `slices` | گزارش هر برش: تعداد درخواستی، تعداد انتخاب‌شده و شناسه‌ها. |

### درباره `items`

- **`content`** متن **کامل** سوال است. فرانت می‌تواند مستقیماً از همین سرویس همه چیزی که برای نمایش سوال لازم دارد را بگیرد و نیاز به صدا زدن `GET /questions/{id}` نیست.
- **`options`** برای سوال چندگزینه‌ای (`MULTIPLE_CHOICE`) پر می‌شود:
  ```json
  "options": [ { "key": "1", "value": "متن گزینه یک" }, { "key": "2", "value": "..." } ]
  ```
  برای سوال تشریحی یا هر سوالی که در دیتابیس گزینه ندارد، مقدار `null` است.
- **`assets`** تصاویر و فایل‌های سوال است. هر asset فیلدهای `id`، `name`، `size`، `format`، `contentType`، `width`، `height` و `data` دارد:
  ```json
  "assets": [ { "id": "...", "contentType": "image/png", "format": "png", "width": 800, "height": 600, "data": "iVBORw0KGgo..." } ]
  ```
  **`data` به‌صورت Base64 است** و در فرانت مستقیم قابل استفاده:
  ```js
  const src = `data:${asset.contentType};base64,${asset.data}`;
  ```
  اگر سوالی asset ندارد، مقدار `null` است.
- فیلدهای `null` در JSON ممکن است حذف شوند (بستگی به تنظیمات Jackson پروژه دارد).

### حالت ناقص

اگر `complete` برابر `false` و `allowPartial` برابر `false` باشد:

```json
{ "complete": false, "requested": 20, "returned": 0, "shortfalls": ["«تستی گاج»: 3 سوال کم است (از 5 درخواستی)"], "items": [], "slices": [...] }
```

یعنی عمداً هیچ سوالی برنمی‌گردد تا مجموعه نیمه‌کاره استفاده نشود. `slices` همچنان پر است و می‌توانید ببینید کدام برش کم آورده.

---

## ۷. رفتار موتور جستجو

1. **ترتیب برش‌ها حفظ می‌شود.** اگر برای برش‌ها `sortBy` داده باشید، خروجی به ترتیب برش‌های درخواست است و داخل هر برش طبق `sortBy`.
2. **بدون `sortBy` همه‌چیز تصادفی است.** اگر برای هیچ برشی `sortBy` تعیین نکنید، هم انتخاب سوال‌ها از دیتابیس با `$sample` انجام می‌شود و هم لیست نهایی `items` بین برش‌ها shuffle می‌شود؛ یعنی هر بار اجرا یک مجموعه و یک ترتیب متفاوت می‌گیرید. اگر فقط برای بعضی برش‌ها `sortBy` بدهید، ترتیب برش‌ها و داخل برش‌ها حفظ می‌شود و shuffle انجام نمی‌شود.
3. **هیچ سوالی تکراری نمی‌آید.** اگر سوالی در برش اول انتخاب شود، در برش‌های بعدی حذف می‌شود.
4. **کمبود جبران می‌شود.** اگر برش به `count` نرسد، تا ۳ بار query دوباره با حذف شناسه‌های انتخاب‌شده اجرا می‌شود. اگر باز هم نرسید، در `shortfalls` گزارش می‌شود.
5. **فیلتر مشترک با فیلتر برش AND می‌شود.** یعنی برش = `commonFilter AND slice.filter`.
6. **مرتب‌سازی قطعی است.** در حالت `sortBy`، یک tie-breaker روی `_id` اضافه می‌شود تا نتیجه در اجراهای مختلف یکسان باشد.
7. **اجرای پرس‌وجو:** اگر `commonFilter` خالی باشد یا فقط یک برش داشته باشید، هر برش یک aggregation مستقل می‌گیرد (بهترین حالت برای استفاده از ایندکس). اگر `commonFilter` پر و برش‌ها بیشتر از یکی باشند، همه در یک `$facet` اجرا می‌شوند.

---

## ۸. مثال‌ها

### ۸.۱ مثال اصلی (عربی دهم، ۲۰ سوال)

```json
{
  "commonFilter": { "courseSubject": "ARABIC", "grade": "TENTH" },
  "slices": [
    {
      "label": "تشریحی نهایی ۱۴۰۰+ با سختی صعودی",
      "filter": { "types": ["DESCRIPTIVE"], "sourceTypes": ["FINAL_EXAM"], "minYear": 1400 },
      "count": 10,
      "sortBy": "difficulty",
      "sortDir": "asc"
    },
    {
      "label": "تستی گاج",
      "filter": { "types": ["MULTIPLE_CHOICE"], "questionSources": ["GACH"] },
      "count": 5
    },
    {
      "label": "تستی کتاب دیگر",
      "filter": { "types": ["MULTIPLE_CHOICE"], "questionSources": ["OTHER_BOOK"] },
      "count": 5
    }
  ],
  "allowPartial": false
}
```

نکته: «۱۰ تای دوم تستی که ۵ تایش گاج و ۵ تایش کتاب دیگر» در واقع **دو برش مستقل** است، نه یک برش. برای همین دو Slice جدا نوشته شده. کدهای `ARABIC` و `GACH` نمونه‌اند و باید با کد واقعی دیتابیس شما جایگزین شوند.

### ۸.۲ یک برش ساده

```json
{
  "slices": [
    { "label": "سخت‌ترین‌ها", "filter": { "minDifficulty": 4 }, "count": 5, "sortBy": "difficulty", "sortDir": "desc" }
  ]
}
```

### ۸.۳ با حذف سوال‌های قبلی (مثلاً برای ساخت آزمون دوم)

```json
{
  "commonFilter": { "grade": "TWELFTH" },
  "slices": [ { "label": "جایگزین", "filter": { "types": ["MULTIPLE_CHOICE"] }, "count": 10, "sortBy": "year", "sortDir": "desc" } ],
  "excludeIds": ["65f1...", "65f2..."],
  "allowPartial": true
}
```

### ۸.۴ چند برش بر اساس مبحث

```json
{
  "commonFilter": { "courseSubject": "MATH", "grade": "ELEVENTH" },
  "slices": [
    { "label": "مشتق", "filter": { "topic": ["DERIVATIVE"] }, "count": 5 },
    { "label": "انتگرال", "filter": { "topic": ["INTEGRAL"] }, "count": 5 },
    { "label": "حد", "filter": { "topic": ["LIMIT"], "maxDifficulty": 2 }, "count": 5 }
  ]
}
```

---

## ۹. محدودیت‌ها و خطاها

| محدودیت | مقدار | پیام خطا |
|---|---|---|
| تعداد برش‌ها | ۱ تا ۲۰ | `تعداد برش‌ها باید بین 1 و 20 باشد` |
| `count` هر برش | ۱ تا ۱۰۰ | `count برش «x» باید بین 1 و 100 باشد` |
| جمع `count`ها | حداکثر ۱۰۰ | `جمع سوال‌ها بیش از 100 است` |
| `sortBy` | فقط ۴ مقدار مجاز | `sortBy نامعتبر در برش «x»` |
| `sortDir` | `asc` یا `desc` | `sortDir نامعتبر در برش «x»` |
| بازه سختی/سال | `min` ≤ `max` | `بازه difficulty نامعتبر است (min > max)` |
| `excludeIds` | حداکثر ۱۰۰۰ | `excludeIds بیش از 1000 مورد است` |
| `slices` خالی | مجاز نیست | خطای اعتبارسنجی ۴۰۰ |

همه این خطاها از سمت HTTP با کد `BAD_INPUT_PARAMETER_VALIDATION` برمی‌گردند و **متن دقیق پیام به کلاینت نمی‌رسد**. برای دیدن پیام واقعی باید لاگ سرور را ببینید.

---

## ۱۰. نمونه curl

```bash
curl -X POST http://localhost:8090/questions/advanced-search \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d '{
    "commonFilter": { "courseSubject": "ARABIC", "grade": "TENTH" },
    "slices": [
      { "label": "تشریحی نهایی", "filter": { "types": ["DESCRIPTIVE"], "sourceTypes": ["FINAL_EXAM"], "minYear": 1400 },
        "count": 10, "sortBy": "difficulty", "sortDir": "asc" },
      { "label": "تستی گاج", "filter": { "types": ["MULTIPLE_CHOICE"], "questionSources": ["GACH"] }, "count": 5 }
    ],
    "allowPartial": true
  }'
```

در ویندوز cmd علامت `\` و تک‌کوتیشن کار نمی‌کند. بدنه را در `body.json` بگذارید و از `-d @body.json` استفاده کنید.

---
