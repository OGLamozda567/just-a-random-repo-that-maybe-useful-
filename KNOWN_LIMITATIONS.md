# Known Limitations & Assumptions

1. **Stack Deviation (Node.js 22 / TypeScript instead of Python 3.12):**
   - Python 3.11 in this container lacks `pip`, `python-docx`, and `weasyprint`. The entire engine, CLI, DOCX/PDF renderers, QA suite, and optional review UI were therefore implemented in TypeScript on Node.js 22 (`node:sqlite`, `docx`, `playwright-core` + local headless Chromium, `@fontsource/noto-sans-jp`/`kr`/`sans`, `pdf-lib`, `pdfjs-dist`, Ghostscript).
2. **Image/Scanned Attachment OCR:**
   - Text extraction runs natively for `.txt`, `.md`, `.pdf` (text-layer PDFs), and `.docx` attachments. Local OCR (e.g., Tesseract) for scanned image-only CVs/certificates is not bundled; image attachments are registered in intake metadata for operator review or multimodal AI inspection.
3. **`--no-ai` Deterministic Mapping vs. Translation:**
   - When `--no-ai` is passed **without** `--ai-json`, the tool deterministically formats the canonical profile into the target pack structure without inventing facts, assuming fields are already in the target language (or flagging untranslated Indonesian labels during QA). For full Indonesian-to-target-language translation offline, Muse supplies pre-written structured JSON via `--ai-json <file>`, or runs with `GEMINI_API_KEY` / `AI_API_KEY`.
4. **DOCX vs. PDF Visual Parity:**
   - PDFs are rendered from HTML/CSS via headless Chromium and DOCX files are generated programmatically via `docx` OOXML primitives using matching tables, typography, and content. Because Microsoft Word/LibreOffice is not installed in the container to convert DOCX back to PDF, minor spacing differences between Chromium PDF and Word DOCX pagination may occur on edge-case multi-page documents; the QA suite verifies OOXML structural integrity and >70% text-shingle parity.
5. **`node:sqlite` Experimental Warning:**
   - Node.js 22.23 prints `ExperimentalWarning: SQLite is an experimental feature` on stderr when importing `node:sqlite`. CLI `--json` stdout remains clean JSON, and callers parsing CLI output should read `stdout` separately from `stderr`.
