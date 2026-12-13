import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  auditTimeline,
  calculateAge,
  formatDateForCountry,
  formatFullDateForCountry,
} from './dates.js';
import { createEmptyProfile, parseWhatsAppMessages } from './intake.js';
import { formatMissingReportIndonesian, validateProfile } from './validator.js';
import { CVWorkflow } from './workflow.js';

test('calculateAge handles exact birthday boundaries per MHLW rule', () => {
  assert.equal(calculateAge('1998-05-14', '2026-05-13'), 27);
  assert.equal(calculateAge('1998-05-14', '2026-05-14'), 28);
  assert.equal(calculateAge('1998-05-14', '2026-12-15'), 28);
});

test('formatDateForCountry formats YYYY-MM and present consistently across all 4 packs', () => {
  assert.equal(formatDateForCountry('2021-04', 'japan'), '2021年4月');
  assert.equal(formatDateForCountry('present', 'japan'), '現在');

  assert.equal(formatDateForCountry('2021-04', 'korea'), '2021.04');
  assert.equal(formatDateForCountry('present', 'korea'), '현재');

  assert.equal(formatDateForCountry('2021-04', 'germany'), '04/2021');
  assert.equal(formatDateForCountry('present', 'germany'), 'heute');

  assert.equal(formatDateForCountry('2021-04', 'english'), 'Apr 2021');
  assert.equal(formatDateForCountry('present', 'english'), 'Present');

  assert.equal(formatFullDateForCountry('2026-12-15', 'japan'), '2026年12月15日');
  assert.equal(formatFullDateForCountry('2026-12-15', 'germany'), '15.12.2026');
});

test('auditTimeline checks oldest-first for Japan, newest-first elsewhere, and detects gaps/overlaps', () => {
  const jpIssues = auditTimeline(
    [
      { label: 'Job B', startDate: '2022-01', endDate: '2024-01' },
      { label: 'Job A', startDate: '2018-01', endDate: '2021-01' },
    ],
    'work',
    'japan'
  );
  assert.ok(jpIssues.some((i) => i.type === 'order'));
  assert.ok(jpIssues.some((i) => i.type === 'gap'));

  const deIssues = auditTimeline(
    [
      { label: 'Job B', startDate: '2020-01', endDate: '2022-06' },
      { label: 'Job A', startDate: '2019-01', endDate: '2020-05' },
    ],
    'work',
    'germany'
  );
  assert.ok(deIssues.some((i) => i.type === 'overlap'));
});

test('WhatsApp parser + validator detects missing Indonesian fields without guessing', () => {
  const base = createEmptyProfile({
    customerName: 'Budi Santoso',
    targetCountry: 'japan',
    applicationType: 'ssw_tokutei_ginou',
  });
  const parsed = parseWhatsAppMessages(
    `Halo kak saya Budi Santoso\nEmail: budi.fictional@example.com\nPendidikan: SMK Negeri 1 Bekasi (2015-2018)\nJLPT N4`,
    base
  );
  assert.equal(parsed.contact.email, 'budi.fictional@example.com');
  assert.equal(parsed.languages[0]?.level, 'JLPT N4');
  // Must NOT guess month when only year was provided
  assert.equal(parsed.education[0]?.startDate, '2015');

  const check = validateProfile(parsed);
  assert.equal(check.readyForDrafting, false);
  const report = formatMissingReportIndonesian(check);
  assert.match(report, /Katakana\/Furigana/i);
  assert.match(report, /tanggal lahir/i);
  assert.match(report, /bulan dan tahun masuk/i);
  assert.match(report, /pasfoto formal/i);
});

test('End-to-end rendering, QA, revision versioning, export, and complete deletion across all 4 country packs', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cvtool-test-'));
  const dbPath = path.join(tmpRoot, 'test.sqlite');
  const ordersDir = path.join(tmpRoot, 'orders');

  const wf = new CVWorkflow({ dbPath, ordersRootDir: ordersDir });

  try {
    // 1. Japan pack (Rirekisho + Shokumu)
    const jpIntake = await wf.intake('samples/japan_intake', { orderId: 'TEST-JP-1' });
    const jpCheck = wf.check('TEST-JP-1');
    assert.equal(jpCheck.check.readyForDrafting, true);
    assert.equal(jpCheck.check.calculatedAge, 28);

    await wf.draft('TEST-JP-1', { noAi: true });
    await wf.render('TEST-JP-1');
    const jpQa = await wf.qa('TEST-JP-1');
    assert.equal(jpQa.passed, true, JSON.stringify(jpQa.reports, null, 2));
    assert.equal(jpQa.reports.length, 2);
    for (const rep of jpQa.reports) {
      assert.equal(rep.expectedPageSize, 'A4');
      assert.ok(rep.thumbnailPaths.length >= 1);
    }

    const jpDeliv = wf.deliver('TEST-JP-1');
    assert.equal(jpDeliv.order.status, 'delivered');
    assert.equal(jpDeliv.files.length, 4); // 2 PDF + 2 DOCX

    // 2. Revision versioning preserves v1 delivered and creates v2
    const rev = await wf.revise('TEST-JP-1', {
      reason: 'Customer updated motivation text',
      requestedBy: 'customer',
      docType: 'rirekisho',
      profilePatch: {
        target: {
          country: 'japan',
          applicationType: 'ssw_tokutei_ginou',
          motivationNotes: '日本の自動車整備現場で安全第一に取り組み、技術力を磨きたく志望いたしました。',
        },
      },
    });
    assert.equal(rev.documents[0].version, 2);
    const showJp = wf.show('TEST-JP-1');
    const rirekishoDocs = showJp.documents.filter((d) => d.documentType === 'rirekisho');
    assert.equal(rirekishoDocs.length, 2);
    assert.equal(rirekishoDocs.find((d) => d.version === 1)?.isDelivered, true);
    assert.equal(rirekishoDocs.find((d) => d.version === 2)?.isDelivered, false);
    assert.ok(showJp.revisions.some((r) => r.toVersion === 2 && r.diffSummary.includes('motivation')));

    // 3. Korea pack (Iryeokseo + Jagisogaeseo) + Blind mode test
    await wf.intake('samples/korea_intake', { orderId: 'TEST-KR-1' });
    await wf.draft('TEST-KR-1', { noAi: true });
    await wf.render('TEST-KR-1');
    const krQa = await wf.qa('TEST-KR-1');
    assert.equal(krQa.passed, true, JSON.stringify(krQa.reports, null, 2));
    assert.equal(krQa.reports.length, 2);

    // Blind variant check
    const krBlindJson = JSON.parse(fs.readFileSync('samples/korea_intake/metadata.json', 'utf8'));
    krBlindJson.orderId = 'TEST-KR-BLIND';
    krBlindJson.options.koreaBlindMode = true;
    const krBlindFile = path.join(tmpRoot, 'kr_blind.json');
    fs.writeFileSync(krBlindFile, JSON.stringify(krBlindJson));
    await wf.intake(krBlindFile);
    await wf.draft('TEST-KR-BLIND', { noAi: true });
    await wf.render('TEST-KR-BLIND');
    const krBlindQa = await wf.qa('TEST-KR-BLIND');
    assert.equal(krBlindQa.passed, true, JSON.stringify(krBlindQa.reports, null, 2));

    // 4. Germany pack (Lebenslauf + Anschreiben)
    await wf.intake('samples/germany_intake', { orderId: 'TEST-DE-1' });
    await wf.draft('TEST-DE-1', { noAi: true });
    await wf.render('TEST-DE-1');
    const deQa = await wf.qa('TEST-DE-1');
    assert.equal(deQa.passed, true, JSON.stringify(deQa.reports, null, 2));
    assert.equal(deQa.reports.length, 2);

    // 5. English pack (US Letter ATS Resume)
    await wf.intake('samples/english_intake', { orderId: 'TEST-EN-1' });
    await wf.draft('TEST-EN-1', { noAi: true });
    await wf.render('TEST-EN-1');
    const enQa = await wf.qa('TEST-EN-1');
    assert.equal(enQa.passed, true, JSON.stringify(enQa.reports, null, 2));
    assert.equal(enQa.reports[0].expectedPageSize, 'Letter');

    // 6. Export & Complete deletion
    const jpClientId = showJp.order.clientId;
    const exported = wf.exportClient(jpClientId);
    assert.equal(exported.orders.length, 1);

    const workspaceBeforeDelete = showJp.order.workspaceDir;
    assert.equal(fs.existsSync(workspaceBeforeDelete), true);

    const deleted = wf.deleteClient(jpClientId);
    assert.equal(deleted.deletedOrders, 1);
    assert.equal(fs.existsSync(workspaceBeforeDelete), false);
    assert.throws(() => wf.show('TEST-JP-1'), /Order not found/);
  } finally {
    wf.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
