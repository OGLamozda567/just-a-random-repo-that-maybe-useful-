# Operator Manual (Muse)

This tool is built for **Muse** (an AI operator running in a Linux terminal/filesystem) to turn messy Indonesian customer intakes from WhatsApp Business into print-ready international CV packages (`PDF` + `DOCX`).

---

## 1. Standard Order Lifecycle

Order statuses follow this state machine:

`intake -> awaiting_info -> drafting -> operator_review -> delivered -> revision_requested -> redelivered -> closed`

---

## 2. Step-by-Step Command Sequence for a Typical Order

Always pass `--json` when running commands programmatically so outputs can be parsed cleanly.

### Step 1: Register Intake
Accepts either a folder (containing `metadata.json` + `.txt`/`.pdf`/`.docx`/photo attachments) or a single `.json` file:

```bash
npm run cli -- intake samples/japan_intake --json
```
Exit code `0` confirms registration and reports the `order.id` and `clientId`.

### Step 2: Validate Profile & Generate Indonesian Missing-Info Questions
```bash
npm run cli -- check ORD-SAMPLE-JP-001 --json
```
- Exit code `0`: Profile is complete and ready for drafting (`status` advances to `drafting`).
- Exit code `2`: Required info or timeline consistency issues exist (`status` stays `awaiting_info`). Copy `indonesianReport` back to the WhatsApp customer to request exact missing facts (e.g., exact graduation month, Katakana furigana, JLPT level, 3:4 formal photo). **Never guess missing facts.**

### Step 3: Draft Target-Language Content
**Option A — `--no-ai` with pre-written structured JSON (recommended when Muse writes/translates the target-language JSON directly):**
```bash
npm run cli -- draft ORD-SAMPLE-JP-001 --no-ai --ai-json path/to/rirekisho.json --doc-type rirekisho --json
```
Or deterministic mapping directly from an already-translated canonical profile:
```bash
npm run cli -- draft ORD-SAMPLE-JP-001 --no-ai --json
```

**Option B — Configured AI Provider (Gemini or OpenAI-compatible):**
```bash
npm run cli -- draft ORD-SAMPLE-JP-001 --json
```
Every draft records the `promptVersion` (from `prompts/*.md`), `aiMode`, `sourceTrace`, and `inferredFlags`.

### Step 4: Render PDF + DOCX
```bash
npm run cli -- render ORD-SAMPLE-JP-001 --json
```
Generates both `.pdf` (via local headless Chromium with offline embedded Noto Sans JP/KR/Latin fonts) and `.docx` (via `docx` OOXML packer) using the naming convention:
`Lastname_Firstname_<Country>_<Document>_v<N>.pdf/.docx`.

### Step 5: Run Pre-Delivery QA Suite
```bash
npm run cli -- qa ORD-SAMPLE-JP-001 --json
```
- Exit code `0`: All critical checks passed.
- Exit code `2`: One or more critical failures (e.g., page limit exceeded, missing font embedding, leftover Indonesian words, age mismatch, Korean character limit exceeded, missing PDF text layer).
- Inspect the generated PNG page thumbnails in `data/orders/<ORDER_ID>/qa/previews/` before delivering.

### Step 6: Deliver Package
```bash
npm run cli -- deliver ORD-SAMPLE-JP-001 --json
```
Assembles the final `.pdf` and `.docx` files into `data/orders/<ORDER_ID>/delivery/`, marks those document versions `isDelivered = true`, and updates order status to `delivered` (or `redelivered` on subsequent versions).

---

## 3. Handling Revisions (Never Overwriting Delivered Versions)

When a customer requests changes or an operator fixes a detail:

```bash
npm run cli -- revise ORD-SAMPLE-JP-001 \
  --reason "Customer updated JLPT date and motivation wording" \
  --by customer \
  --no-ai \
  --ai-json path/to/updated_draft.json \
  --json
```
- Creates `v2` (leaving delivered `v1` intact on disk and in SQLite).
- Records a field-level `diffSummary` in the `revisions` table.
- Automatically re-renders PDF + DOCX and runs QA on `v2`.
- Run `deliver` again to produce the redelivery package (`status: redelivered`).

---

## 4. Queue Management & Inspection

```bash
# List orders needing review or approaching a deadline
npm run cli -- list --status operator_review --deadline-before 2026-12-31 --json

# Inspect full order history, profile, documents, and revisions
npm run cli -- show ORD-SAMPLE-JP-001 --json
```

---

## 5. Privacy, Export, Deletion & Retention Policy

Customer intakes contain sensitive PII (passports/dates of birth, addresses, phone numbers, photos, certificates).

1. **Local-Only Storage:** All data stays in `data/cvtool.sqlite` and `data/orders/<ORDER_ID>/`. No external analytics or uploads occur.
2. **Per-Client Export:**
   ```bash
   npm run cli -- export-client CLI-andi_pratama --out andi_export.json
   ```
3. **Complete Deletion (Database + Files):**
   ```bash
   npm run cli -- delete-client CLI-andi_pratama --confirm
   ```
   Removes all SQLite rows (`clients`, `orders`, `raw_intakes`, `documents`, `revisions`, `audit_events`) and recursively deletes every order workspace directory for that client.
4. **Recommended Retention Policy:**
   - Keep active orders until 30 days after `closed` status (to cover minor post-delivery typo requests).
   - Run `delete-client <clientId> --confirm` automatically once the 30-day post-closure window expires, or immediately upon customer erasure request.
   - Never copy real customer files into `samples/`, `tests/`, or git commits.
