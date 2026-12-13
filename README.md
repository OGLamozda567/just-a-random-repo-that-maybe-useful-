# CV Production Workbench & CLI

A local-first, privacy-preserving CV production system built for an Indonesian CV-writing service serving international job, internship, SSW, and Ausbildung applicants across **Japan**, **South Korea**, **Germany**, and **English-speaking markets**.

## Stack & Documented Rationale

- **Runtime:** Node.js 22 + TypeScript (`tsx`)
  - *Note on stack choice:* While the original brief listed Python 3.12 + `python-docx` + WeasyPrint as the default preference, this environment ships Python 3.11 without `pip` and natively runs Node.js 22 with built-in SQLite (`node:sqlite`), headless Chromium (`/ms-playwright`), Ghostscript (`gs`), and Express/Vite on port 3000. Using TypeScript across the CLI, core engine, DOCX/PDF renderers, QA suite, tests, and optional local review UI keeps one unified schema and zero native C++ build issues.
- **Database:** SQLite via built-in `node:sqlite` (`data/cvtool.sqlite`).
- **Word (`.docx`) Renderer:** `docx` (OOXML package generation) + `mammoth` / `jszip` (intake & QA verification).
- **PDF Renderer:** Local headless Chromium (`playwright-core`) rendering HTML/CSS with bundled offline `@fontsource/noto-sans-jp`, `@fontsource/noto-sans-kr`, and `@fontsource/noto-sans` WOFF2 fonts (zero external CDN requests).
- **PDF QA & Thumbnails:** `pdf-lib` (page count, page dimensions, embedded font verification), `pdfjs-dist` (ATS text extraction), and Ghostscript `gs` (PNG page previews).
- **Optional Local Preview UI:** React + Express on port `3000` (optional; every order can be completed 100% via CLI).

## Setup & Environment Variables

1. Install dependencies:
   ```bash
   npm install
   ```
2. Optional AI environment variables (copy `.env.example` to `.env`, never commit secrets):
   - **OpenAI-compatible provider:**
     - `AI_BASE_URL` (e.g. `https://api.openai.com/v1`)
     - `AI_API_KEY` or `OPENAI_API_KEY`
     - `AI_MODEL` (default `gpt-4o-mini`)
   - **Gemini provider:**
     - `GEMINI_API_KEY`
     - `GEMINI_MODEL` (default `gemini-4-hydrogen`)
   - **Offline mode (`--no-ai`):** No API key needed; supply structured JSON via `--ai-json` or use deterministic profile mapping.
   - **Storage paths (optional):** `CVTOOL_DB_PATH` (default `data/cvtool.sqlite`), `CVTOOL_ORDERS_DIR` (default `data/orders`), `CVTOOL_CHROMIUM_PATH`.

## Running Tests & Generating Sample Outputs

```bash
# Run automated unit + end-to-end rendering/QA/revision tests
npm test

# Generate all 4 fictional sample orders + PDF/DOCX outputs in samples/outputs/
npx tsx scripts/generate_samples.ts

# Start optional local Operator Preview & Review Workbench on http://localhost:3000
npm run dev
```

## Documentation

- `docs/standards.md` — Researched standards per country pack with source URLs.
- `docs/operator-manual.md` — Step-by-step CLI workflow and privacy retention guide for Muse.
- `prompts/*.md` — Editable country/document AI prompt templates with version tags and fact-lock rules.
- `KNOWN_LIMITATIONS.md` — Honest summary of scope boundaries and assumptions.
