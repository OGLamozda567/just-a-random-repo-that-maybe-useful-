# Build Prompt — CV Production Tool (for another agent)

Copy everything below the line and give it to the building agent.

---

You are a senior software engineer and document-automation specialist. Build a complete, production-ready CV production tool for a paid CV-writing service based in Indonesia. Do not build a demo or a landing page. Build the working internal tool, test it end to end with fictional sample clients, and hand over code, sample outputs, and an operator manual.

## 1. Who operates this tool

- The operator is **Muse, an AI agent** with its own Linux computer, terminal, filesystem, and browser. When an order comes in, Muse produces the CV.
- Therefore optimise for an AI operator, not for a human clicking a pretty UI: a clean **CLI + structured JSON in/out** is the primary interface. A small local web UI for preview/review is welcome but optional and must not be required to complete an order.
- Recommended stack (deviate only with a documented reason): Python 3.12, SQLite, `python-docx` for Word, and a PDF renderer that embeds fonts correctly for Japanese/Korean text (e.g. WeasyPrint from HTML/CSS, or ReportLab). Bundle or require Noto Sans JP, Noto Sans KR, and a clean Latin font. Everything must run locally and offline except the optional AI call.
- Local-first and private by default: no telemetry, no external uploads, no sending documents anywhere. Secrets only via environment variables; never hard-code API keys.

## 2. Business context

- The service sells CV creation for Indonesians applying for jobs abroad.
- Customer intake will arrive through a **WhatsApp Business bot** that simply forwards whatever the customer sends. This tool must accept that messy reality: raw chat text (Indonesian, informal, incomplete), an old CV as PDF/DOCX/image, a photo, certificates, and order metadata.
- Pricing, payment, packages, and customer-facing chat are handled in WhatsApp later and are **out of scope**. No payment gateway, no public sign-up, no customer login.
- Application types are all-round — whatever the customer needs: internships/trainee programmes, specified skilled worker routes, Ausbildung/vocational training, entry-level, experienced professional, career change, and study applications where a CV is required. The tool must adapt sections and emphasis to the target role, not force one profile shape.

## 3. Required outputs (country packs)

Every order produces **both PDF and DOCX**, visually consistent with each other, print-ready, with correct page size and embedded fonts. File naming: `Lastname_Firstname_<Country>_<Document>_v<N>.pdf/.docx`.

Before building each country pack, research the current standard from authoritative sources (government employment agencies, official guidance, reputable career bodies), record what you found with source URLs in `docs/standards.md`, and implement to that standard. Do not copy copyrighted commercial templates. The baseline requirements below are the minimum; correct them if your research shows they are outdated, and note the correction in `docs/standards.md`.

### 3.1 Japan — Japanese only
Two documents, always together:
1. **履歴書 (rirekisho)** — fixed-form personal history, based on the MHLW 2021 recommended model: submission date; name with furigana; date of birth with automatically calculated age as of the submission date; optional gender field (leave blank unless the customer explicitly wants it filled); photo box approx. 30×40 mm; address with postal code and furigana, phone, email; education and work history as separate chronological blocks, **oldest first**, entry/graduation and joining/leaving on separate lines with year and month, formal unabbreviated school/company names, closing with 以上; licences and qualifications with dates; 志望動機 (motivation, tailored to the target company/role when known); 本人希望記入欄 (applicant requests, or a standard polite line when there is nothing specific). Do **not** include spouse, dependents, or commute-time fields.
2. **職務経歴書 (shokumu keirekisho)** — free-format career history, A4, 1–2 pages (3 maximum): 職務要約 (3–5 line career summary), detailed work history per employer (industry, role, period, duties, quantified results), 活かせる経験・知識・技術 (skills/tools/languages), qualifications, and 自己PR (self-PR linking strengths to the target role). Polite business Japanese throughout; consistent date format (YYYY年M月).

### 3.2 South Korea — Korean only
- **이력서 (iryeokseo)** — structured, table-based, scannable, 1 page standard (2 only for very experienced applicants), A4.
- Sections: 인적사항 (personal information: name in original script **plus** Korean Hangul transliteration used consistently everywhere, nationality, contact, address; date of birth and photo as configurable toggles — photo approx. 3×4 cm, formal ID style), 학력 (education, reverse-chronological, before work experience), 경력 (work experience, reverse-chronological, factual scope plus measurable outcomes), 자격증 (certifications, including exact TOPIK level/score when provided), 어학/기술 (languages and skills with measurable levels), 수상/활동 (awards/activities) when relevant.
- Support a **blind-hiring variant** (no photo, no date of birth, no school-identifying details beyond what the form allows) for public-sector-style applications, selectable per order.
- Never include resident registration number, religion, family background, height/weight, or marital status. Military service only if the customer states it and it is relevant; never assume it.
- Optional add-on module: **자기소개서 (self-introduction essay)** with configurable section prompts and Korean character limits per section (typically 500–1,000 characters), with a live character counter in the QA report.

### 3.3 Germany — German only
- **Lebenslauf** — tabular CV (*tabellarischer Lebenslauf*), A4, maximum 2 pages, reverse-chronological within each section, month + year for every entry, dates in the left column and details on the right.
- Sections: Persönliche Daten (name, address/city, phone, email, optional LinkedIn), Berufserfahrung (3–5 concise bullets per role, quantified where the facts allow), Ausbildung/Studium, Weiterbildung, Kenntnisse (languages rated on the CEFR A1–C2 scale, IT/tools, driving licence class where relevant), Interessen only when genuinely relevant.
- Photo, date/place of birth, and nationality are **optional toggles, off by default in the data model but easy to enable per order**: a photo is customary in Germany but not required and must never be demanded. Never include marital status or religion.
- Optional closing line: place, date, and signature image. Flag unexplained timeline gaps in the QA report instead of hiding them.
- Optional add-on module: **Anschreiben** (cover letter), one page, DIN 5008-style business-letter layout, tailored to the target employer/role.

### 3.4 English — US and other English-speaking countries
- **Resume** (not an academic CV unless the order explicitly asks for one): single column, reverse-chronological, standard section headings (Professional Summary, Skills, Work Experience, Education, Certifications, Projects as relevant), contact details in the body of the page (never only in a header/footer), no tables/text boxes/icons/skill bars, common font at 10.5–12 pt, consistent date format.
- Length: 1 page for students/early career, 2 pages for experienced professionals. Page size toggle: US Letter for US applications, A4 for other English-speaking countries.
- **No photo, no date of birth, no marital status, no nationality** in this pack.
- Achievement bullets in action-verb + task + measurable result form. Support keyword alignment against a supplied job description **without keyword stuffing and without inventing experience**.
- PDF must contain a real, selectable text layer (ATS-readable), and the QA step must verify text extraction.

## 4. Intake and data model

- Accept an order as a folder or JSON payload containing: order metadata (order ID, customer name, WhatsApp number, target country, target role/company, application type, deadline, package notes), raw customer messages (plain text), and attachment files (old CV PDF/DOCX/images, photo, certificates).
- Parse what you can automatically (extract text from PDF/DOCX; OCR is optional but, if included, must run locally), then normalise everything into **one canonical client-profile JSON schema** shared by all country packs: identity, contact, photo, education[], work[], skills[], languages[] (with CEFR/JLPT/TOPIK levels), certifications[], awards[], projects[], references (only if supplied), target role/company, and free-text notes.
- Validate the profile and produce a **missing-information report in Indonesian**, phrased as polite questions the WhatsApp bot/operator can send to the customer (e.g. exact graduation month, JLPT level, formal photo). The tool must never silently guess missing facts.
- **Fact-lock rule (critical):** the AI may translate, rephrase, restructure, and quantify only what the customer actually provided. It must never invent employers, dates, degrees, certificates, language levels, achievements, or numbers. Anything inferred must be flagged in the QA report for operator approval. Keep a source trace: every generated section should be traceable to the intake data it came from.

## 5. AI layer

- AI assistance is required for: translating Indonesian source material into Japanese/Korean/German/English CV language; rewriting duties into professional, quantified bullets; drafting motivation/self-PR/cover-letter/self-introduction text from supplied facts; and tailoring emphasis to a supplied job description.
- Make the AI provider pluggable: an OpenAI-compatible API via environment variables **and** a `--no-ai` structured mode where the operator (Muse) supplies already-written target-language content as JSON and the tool only validates and renders. The tool must be fully usable in `--no-ai` mode.
- Ship the prompts you use as editable files in the repo (one per country/document), with the fact-lock rule and each country's conventions written into them. Log which prompt version produced each document version.
- Language quality checks: consistent transliteration of the customer's name, correct date/number formats per country, no leftover Indonesian text in the final document, no placeholder text.

## 6. Database, orders, and revisions

- SQLite database storing: clients, orders, raw intake payloads, canonical profiles, generated documents, and a full **revision history** (every version kept, with timestamp, what changed, and who/what requested it — customer revision, operator edit, or regeneration).
- Order status workflow: `intake → awaiting_info → drafting → operator_review → delivered → revision_requested → redelivered → closed`, with the ability to list orders by status and deadline.
- Regenerating a document creates a new version; it never overwrites a delivered version. Provide a simple diff/summary between versions.
- Privacy: customer data is sensitive personal data. Store it only in the local database and order folders, support per-client export and **complete deletion** (database rows + files), and document a retention recommendation in the operator manual. No customer data in logs, tests, or sample outputs — samples must use fictional people.

## 7. Operator workflow (CLI)

Provide documented commands covering at minimum:
- `intake` — register an order from a folder/JSON payload, parse attachments, create the canonical profile.
- `check` — validate a profile; print the Indonesian missing-information questions and any inconsistencies (date overlaps, gaps, age mismatch, missing photo for packs that expect one).
- `draft` — generate target-language content (AI or `--no-ai` JSON) for a chosen country pack.
- `render` — produce DOCX + PDF for a document version.
- `qa` — run the QA suite (below) and print a pass/fail report.
- `revise` — record a revision request and produce the next version.
- `deliver` — assemble the final delivery package (PDF + DOCX, correct filenames) and mark the order delivered.
- `list` / `show` — orders by status/deadline; full history of one order.

Every command must be scriptable: non-interactive flags, meaningful exit codes, and `--json` output mode, because the operator is an AI agent. Human-readable output is the default; `--json` is for Muse.

## 8. QA suite (must run before delivery)

- Page count within the country pack's limit; correct page size; fonts embedded; CJK characters render (no tofu/missing glyphs).
- PDF text layer extractable; DOCX opens cleanly and matches the PDF content.
- No placeholder/lorem/leftover source-language text; name transliteration consistent; dates consistent and in the country's format; age calculation correct (Japan pack).
- Fact-lock audit: list any statement in the document that cannot be traced to intake data.
- Timeline audit: gaps, overlaps, and out-of-order entries flagged per pack rules (oldest-first for Japan, newest-first elsewhere).
- Photo present/absent exactly as the order's toggles require, correct aspect ratio, not distorted.
- Render page thumbnails/previews so the operator can visually inspect layout before delivery.

## 9. Deliverables and acceptance criteria

Hand over:
1. The complete source code in a clean repository with a README (setup, dependencies, fonts, environment variables, how to run tests).
2. `docs/standards.md` — the researched standard for each country pack, with source URLs and the date checked.
3. `docs/operator-manual.md` — step-by-step order handling for Muse, including the exact command sequence for a typical order and how to handle missing information and revisions.
4. Fictional sample orders (at least one per country pack, including one messy WhatsApp-style Indonesian intake) with their generated PDF + DOCX outputs.
5. Automated tests covering: profile validation, age calculation, date formatting per country, missing-info detection, rendering smoke tests for every pack, and revision versioning. All tests must pass.
6. A short `KNOWN_LIMITATIONS.md` — anything incomplete, assumed, or needing a human decision. Be honest; do not claim features that do not work.

Acceptance test: given a new fictional Indonesian intake for each country, the operator can run intake → check → draft → render → qa → deliver without editing code, and receives a correct, print-ready PDF + DOCX pair per document, with a QA report showing no critical failures and a revision history recorded in the database.

## 10. Working rules

- Ask clarifying questions only where a wrong guess would be expensive; otherwise make a sensible decision, document it, and keep building.
- Prefer boring, reliable technology over novelty. This tool handles paying customers' personal data and deadlines.
- Never fabricate customer facts, never send anything to customers or third parties, and never include real personal data in the repo.
- Build in this order: data model + intake/check → one country pack end to end (Japan first, it is the most format-sensitive) → rendering + QA → remaining packs → AI layer → revision/delivery polish. Report progress at each stage with evidence (test results, sample output paths), not just claims.
