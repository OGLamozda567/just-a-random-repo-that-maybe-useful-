# Country CV & Resume Standards

Date checked: 2026-12-12

This document records the authoritative standards researched prior to implementing each country pack in this tool. No copyrighted commercial templates were copied; all HTML/CSS and DOCX layouts were built cleanly from these specifications.

---

## 1. Japan — 履歴書 (Rirekisho) & 職務経歴書 (Shokumu Keirekisho)

### Authoritative Sources
- **Ministry of Health, Labour and Welfare (MHLW / 厚生労働省)** — 新たな履歴書の様式例 (2021年4月公表 / 令和3年4月作成):
  - https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/koyou_roudou/koyou/jakunen/index.html
  - Fair Recruitment Guidelines (公正な採用選考の基本): https://www.mhlw.go.jp/www2/topics/seido/anteikyoku/saiyou/
- **Hello Work Internet Service (ハローワークインターネットサービス)** — 履歴書・職務経歴書の書き方:
  - https://www.hellowork.mhlw.go.jp/member/career_doc.html

### Verified Standard & Implementation Rules
1. **MHLW 2021 Rirekisho Model Updates (replacing pre-2020 JIS standard):**
   - The **gender field (`※性別`) is optional** (`記載は任意です。未記載とすることも可能です。`). Our pack leaves it blank by default unless explicitly requested via `options.japanGender`.
   - **Four legacy JIS fields are excluded:** spouse (`配偶者`), spouse support obligation (`配偶者の扶養義務`), dependents (`扶養家族数`), and commute time (`通勤時間`). Our QA suite explicitly blocks these fields.
2. **Required Rirekisho Structure:**
   - Submission date (`YYYY年M月D日現在`), name with furigana (`ふりがな` / Katakana), date of birth (`YYYY年M月D日生`) with **exact age as of submission date** (`満 N 歳`).
   - Portrait photo box **30×40 mm** (`3:4` aspect ratio).
   - Postal code (`〒`), address with furigana field, phone, and email.
   - Separate chronological blocks for **学歴** (education) and **職歴** (work), **oldest first**, with entry (`入学`/`入社`) and exit (`卒業`/`退社`/`現在に至る`) on separate rows with year and month, closing with right-aligned `以上`.
   - Licences & qualifications (`免許・資格`) with `YYYY年M月`, tailored motivation (`志望動機`), and applicant requests (`本人希望記入欄`, defaulting to `貴社の規定に従います。`).
3. **職務経歴書 (Shokumu Keirekisho):**
   - A4, 1–2 pages (3 max), polite business Japanese throughout, consistent `YYYY年M月` date format.
   - Sections: `職務要約`, detailed `職務経歴` per employer (industry, period, role, employment type, duties, quantified results), `活かせる経験・知識・技術`, `保有資格・免許`, `自己PR`, closing `以上`.

---

## 2. South Korea — 이력서 (Iryeokseo) & 자기소개서 (Jagisogaeseo)

### Authoritative Sources
- **Ministry of Employment and Labor (MOEL / 고용노동부)** & **Work24 / Employment24 (고용24 / 구 워크넷)** — 채용절차의 공정화에 관한 법률 (Fair Hiring Procedure Act) & 기초심사자료 표준양식 (Standard Resume & Self-Introduction Guide):
  - https://www.moel.go.kr
  - https://www.work24.go.kr
- **Korea Policy Briefing (정책브리핑 / korea.kr)** — 공공기관 및 민간 블라인드 채용 가이드라인 (Blind Recruitment Guidelines):
  - https://www.korea.kr

### Verified Standard & Implementation Rules
1. **Standard & Blind-Hiring Compliance:**
   - Strictly exclude **resident registration number (주민등록번호), religion (종교), family background/parents' occupation (가족관계), height/weight (신장·체중), and marital status (혼인여부)**. Military service (`병역사항`) is omitted unless explicitly supplied by the customer and relevant.
   - **Blind-hiring mode (`options.koreaBlindMode: true`)** omits photo, date of birth, full street address, and anonymizes school names (`OO대학교 / OO학교 (블라인드)`), while keeping degrees, majors, dates, work history, and certifications.
2. **Required Iryeokseo Structure:**
   - A4, table-based, 1 page standard (2 max for extensive experience).
   - `인적사항`: consistent Korean Hangul transliteration paired with original Latin script, nationality, phone, email, address; configurable DOB and 3×4 cm photo toggles.
   - `학력사항` (reverse-chronological) placed **before** `경력사항` (reverse-chronological with measurable outcomes).
   - `자격증` (including exact TOPIK level and score), `어학 및 직무기술`, and `수상 및 대외활동`.
   - Date format: `YYYY.MM`.
3. **자기소개서 (Jagisogaeseo):**
   - Optional add-on with configurable section prompts and strict Korean character limits (`maxChars`, typically 500–1,000자), verified in QA with live character counts. Blind mode prohibits leaking applicant full name inside essay prose.

---

## 3. Germany — Tabellarischer Lebenslauf & DIN 5008 Anschreiben

### Authoritative Sources
- **Bundesagentur für Arbeit (Federal Employment Agency)** — Bewerbung: Lebenslauf & Anschreiben erstellen:
  - https://www.arbeitsagentur.de/arbeitslos-arbeit-finden/bewerbung-schreiben
  - https://www.arbeitsagentur.de
- **DIN 5008** (Schreib- und Gestaltungsregeln für die Text- und Informationsverarbeitung) business letter conventions via Bundesagentur für Arbeit & German career guidance.

### Verified Standard & Implementation Rules
1. **Tabellarischer Lebenslauf:**
   - A4, maximum 2 pages, **reverse-chronological** within each section.
   - Two-column tabular structure: `MM/YYYY – MM/YYYY` (or `heute`) on the left, role/company/bullets on the right.
   - Sections: `Persönliche Daten`, `Berufserfahrung` (3–5 concise bullets per role), `Ausbildung / Studium`, `Weiterbildung`, `Kenntnisse` (languages rated on **CEFR A1–C2**, IT tools, driving licence class), and `Interessen` only when relevant.
   - **Privacy & Toggles:** Under AGG (Allgemeines Gleichbehandlungsgesetz), photo, date/place of birth, and nationality are **optional and off by default** in our canonical data model, toggleable per order. Marital status (`Familienstand`) and religion (`Konfession`) are never included.
   - Unexplained timeline gaps (>3 months) are flagged in the QA report rather than hidden.
   - Optional closing `Ort, Datum` and digital signature image.
2. **Anschreiben (Optional Add-On):**
   - Strictly 1 A4 page following DIN 5008 business letter layout (sender block, recipient address block, right-aligned `Ort, DD.MM.YYYY`, bold subject line without the word "Betreff:", salutation, concise body without weak subjunctives, `Mit freundlichen Grüßen`).

---

## 4. English — US & International ATS Resume

### Authoritative Sources
- **US Department of Labor / CareerOneStop** & modern Applicant Tracking System (ATS) formatting standards:
  - https://www.careeronestop.org/JobSearch/Resumes/resume-guide.aspx

### Verified Standard & Implementation Rules
1. **ATS-Safe Single-Column Layout:**
   - Strict single-column vertical flow: **no tables, no text boxes, no icons, no skill bars, no multi-column sidebars**.
   - Contact details (city/country, phone, email, LinkedIn) placed directly in the **page body**, never hidden in document headers or footers.
   - Standard headings: `Professional Summary`, `Skills`, `Work Experience`, `Education`, `Certifications`, `Projects`.
   - Clean sans-serif (`Noto Sans`, 10.5 pt body), consistent `MMM YYYY - MMM YYYY` dates, reverse-chronological order, action-verb + task + measurable result bullets.
2. **Page Size & Privacy:**
   - Page size toggle: **US Letter (8.5 × 11 in)** for US applications; **A4 (210 × 297 mm)** for UK/Australia/Singapore/international applications.
   - Length: 1 page for students/early career, 2 pages max for experienced professionals.
   - **Strictly no photo, no date of birth, no marital status, no nationality.**
   - QA verifies selectable text layer via `pdfjs-dist` extraction.
