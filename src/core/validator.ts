import fs from 'node:fs';
import { auditTimeline, calculateAge, parseYearMonth } from './dates.js';
import { checkPhotoAspectRatio } from './imageMeta.js';
import type {
  CanonicalProfile,
  MissingInfoQuestion,
  ProfileCheckResult,
} from './schema.js';

export function validateProfile(profile: CanonicalProfile): ProfileCheckResult {
  const missingQuestions: MissingInfoQuestion[] = [];
  const warnings: string[] = [];
  const country = profile.target.country;

  // 1. Identity & contact basics
  if (!profile.identity.fullName?.trim()) {
    missingQuestions.push({
      field: 'identity.fullName',
      severity: 'required',
      questionId: 'full_name',
      questionIndonesian:
        'Mohon informasikan nama lengkap Anda sesuai paspor atau KTP agar penulisan di CV konsisten.',
      reason: 'Full legal name is required across all country packs.',
    });
  }

  if (!profile.contact.email?.trim()) {
    missingQuestions.push({
      field: 'contact.email',
      severity: 'required',
      questionId: 'email',
      questionIndonesian:
        'Alamat email aktif yang Anda gunakan untuk melamar kerja apa ya?',
      reason: 'Email address is required in contact details.',
    });
  }

  if (!profile.contact.phone?.trim()) {
    missingQuestions.push({
      field: 'contact.phone',
      severity: 'required',
      questionId: 'phone',
      questionIndonesian:
        'Nomor telepon/WhatsApp aktif yang bisa dihubungi oleh pihak perekrut nomor berapa ya?',
      reason: 'Phone number is required in contact details.',
    });
  }

  if (!profile.contact.address?.trim() && !profile.contact.city?.trim()) {
    missingQuestions.push({
      field: 'contact.address',
      severity: country === 'japan' || country === 'germany' ? 'required' : 'recommended',
      questionId: 'address',
      questionIndonesian:
        'Mohon informasikan alamat domisili lengkap Anda saat ini (termasuk kota dan kode pos).',
      reason: 'Current address/city is required for Japan/Germany and recommended elsewhere.',
    });
  }

  // 2. Country-specific identity & photo rules
  let calculatedAge: number | undefined;
  if (profile.identity.dateOfBirth) {
    try {
      const refDate =
        country === 'japan' ? profile.options.japanSubmissionDate : undefined;
      calculatedAge = calculateAge(profile.identity.dateOfBirth, refDate);
      if (calculatedAge < 15 || calculatedAge > 80) {
        warnings.push(
          `Calculated age (${calculatedAge}) from DOB ${profile.identity.dateOfBirth} looks unusual.`
        );
      }
    } catch {
      warnings.push(
        `Date of birth "${profile.identity.dateOfBirth}" is not in ISO YYYY-MM-DD format.`
      );
    }
  }

  if (country === 'japan') {
    if (!profile.identity.furigana?.trim()) {
      missingQuestions.push({
        field: 'identity.furigana',
        severity: 'required',
        questionId: 'japan_furigana',
        questionIndonesian:
          'Untuk CV Jepang (Rirekisho), apakah Anda sudah memiliki penulisan nama dalam Katakana/Furigana? Jika belum, mohon konfirmasi pelafalan nama Anda.',
        reason: 'MHLW Rirekisho requires furigana above the applicant name.',
      });
    }
    if (!profile.identity.dateOfBirth?.trim()) {
      missingQuestions.push({
        field: 'identity.dateOfBirth',
        severity: 'required',
        questionId: 'dob',
        questionIndonesian:
          'Mohon informasikan tanggal lahir lengkap Anda (tanggal, bulan, tahun) untuk penghitungan usia pada Rirekisho.',
        reason: 'MHLW Rirekisho requires DOB and calculated age as of submission date.',
      });
    }
    if (!profile.contact.postalCode?.trim()) {
      missingQuestions.push({
        field: 'contact.postalCode',
        severity: 'recommended',
        questionId: 'postal_code',
        questionIndonesian:
          'Kode pos alamat tempat tinggal Anda saat ini berapa ya? (Diperlukan untuk kolom alamat Rirekisho).',
        reason: 'Rirekisho address header includes postal code.',
      });
    }
    if (!profile.photo?.path || !fs.existsSync(profile.photo.path)) {
      missingQuestions.push({
        field: 'photo',
        severity: 'required',
        questionId: 'japan_photo',
        questionIndonesian:
          'Untuk Rirekisho Jepang, mohon kirimkan pasfoto formal terbaru (rasio 3:4 / ukuran 30×40 mm, latar polos, pakaian rapi/jas).',
        reason: 'Japan Rirekisho expects a formal 30×40mm portrait photo.',
      });
    } else {
      const photoCheck = checkPhotoAspectRatio(profile.photo, 0.75, 0.15);
      if (!photoCheck.ok) {
        warnings.push(`Japan photo check: ${photoCheck.reason}`);
      }
    }
    if (!profile.languages.some((l) => /japanese|jepang/i.test(l.language))) {
      missingQuestions.push({
        field: 'languages.japanese',
        severity: 'recommended',
        questionId: 'jlpt_level',
        questionIndonesian:
          'Tingkat kemampuan bahasa Jepang Anda saat ini apa ya (misalnya JLPT N5/N4/N3/N2/N1 atau JFT-Basic A2) dan kapan sertifikat diperoleh?',
        reason: 'Japanese language level is critical for Japan applications.',
      });
    }
  }

  if (country === 'korea') {
    if (!profile.identity.hangulName?.trim()) {
      missingQuestions.push({
        field: 'identity.hangulName',
        severity: 'required',
        questionId: 'korea_hangul_name',
        questionIndonesian:
          'Apakah Anda sudah memiliki penulisan nama resmi dalam huruf Hangul Korea? Mohon konfirmasikan agar konsisten di seluruh dokumen 이력서.',
        reason: 'Korean Iryeokseo uses original script + consistent Hangul transliteration.',
      });
    }
    if (!profile.options.koreaBlindMode) {
      if (profile.options.koreaIncludeDob !== false && !profile.identity.dateOfBirth) {
        missingQuestions.push({
          field: 'identity.dateOfBirth',
          severity: 'recommended',
          questionId: 'dob',
          questionIndonesian:
            'Karena format non-blind dipilih, mohon kirimkan tanggal lahir lengkap Anda (atau beri tahu jika ingin memakai mode blind tanpa tanggal lahir).',
          reason: 'DOB toggle is enabled for standard Korean Iryeokseo.',
        });
      }
      if (profile.options.koreaIncludePhoto !== false && (!profile.photo?.path || !fs.existsSync(profile.photo.path))) {
        missingQuestions.push({
          field: 'photo',
          severity: 'recommended',
          questionId: 'korea_photo',
          questionIndonesian:
            'Mohon kirimkan pasfoto formal ukuran 3×4 cm (latar polos, pakaian rapi) untuk 이력서, atau konfirmasi jika ingin menggunakan format blind tanpa foto.',
          reason: 'Photo toggle is enabled for standard Korean Iryeokseo.',
        });
      }
    }
    if (!profile.languages.some((l) => /korean|korea/i.test(l.language))) {
      missingQuestions.push({
        field: 'languages.korean',
        severity: 'recommended',
        questionId: 'topik_level',
        questionIndonesian:
          'Apakah Anda memiliki sertifikat TOPIK (misalnya TOPIK I Level 2 atau TOPIK II Level 4 beserta skornya) atau EPS-TOPIK? Jika ada, mohon info level, skor, dan tanggal ujiannya.',
        reason: 'TOPIK level/score is key for Korean applications.',
      });
    }
  }

  if (country === 'germany') {
    if (profile.options.germanyIncludePhoto && (!profile.photo?.path || !fs.existsSync(profile.photo.path))) {
      missingQuestions.push({
        field: 'photo',
        severity: 'recommended',
        questionId: 'germany_photo',
        questionIndonesian:
          'Anda mengaktifkan opsi foto di Lebenslauf — mohon kirimkan foto profesional (Bewerbungsfoto) dengan latar bersih.',
        reason: 'germanyIncludePhoto is enabled but photo file is missing.',
      });
    }
    if (profile.options.germanyIncludeDob && !profile.identity.dateOfBirth) {
      missingQuestions.push({
        field: 'identity.dateOfBirth',
        severity: 'recommended',
        questionId: 'dob',
        questionIndonesian:
          'Karena Anda ingin mencantumkan tanggal lahir di Lebenslauf, mohon kirimkan tanggal lahir lengkap Anda.',
        reason: 'germanyIncludeDob is enabled.',
      });
    }
    if (!profile.languages.some((l) => /german|jerman|deutsch/i.test(l.language))) {
      missingQuestions.push({
        field: 'languages.german',
        severity: 'recommended',
        questionId: 'german_cefr',
        questionIndonesian:
          'Tingkat bahasa Jerman Anda saat ini menurut skala CEFR (A1, A2, B1, B2, C1, C2) di level berapa ya? (Misalnya Goethe-Zertifikat B1/B2).',
        reason: 'German Lebenslauf expects CEFR levels for languages.',
      });
    }
  }

  if (country === 'english') {
    if (profile.photo?.path) {
      warnings.push(
        'Intake contains a photo, which will be excluded from the English ATS Resume pack per US/international ATS rules.'
      );
    }
  }

  // 3. Education & Work date completeness
  if (profile.education.length === 0) {
    missingQuestions.push({
      field: 'education',
      severity: 'required',
      questionId: 'education_list',
      questionIndonesian:
        'Mohon informasikan riwayat pendidikan Anda (nama sekolah/universitas lengkap tanpa singkatan, jurusan, bulan & tahun masuk serta bulan & tahun lulus).',
      reason: 'No education entries present in profile.',
    });
  } else {
    for (const edu of profile.education) {
      if (!parseYearMonth(edu.startDate) || !parseYearMonth(edu.endDate)) {
        missingQuestions.push({
          field: `education.${edu.id}.dates`,
          severity: country === 'japan' || country === 'germany' ? 'required' : 'recommended',
          questionId: `edu_dates_${edu.id}`,
          questionIndonesian: `Untuk pendidikan di "${edu.institution}", mohon konfirmasi bulan dan tahun masuk serta bulan dan tahun lulus tepatnya (misalnya Juli 2018 – Juni 2022).`,
          reason: `Education entry "${edu.institution}" is missing exact month/year dates.`,
        });
      }
    }
  }

  if (profile.work.length > 0) {
    for (const w of profile.work) {
      if (!parseYearMonth(w.startDate) || !parseYearMonth(w.endDate)) {
        missingQuestions.push({
          field: `work.${w.id}.dates`,
          severity: country === 'japan' || country === 'germany' ? 'required' : 'recommended',
          questionId: `work_dates_${w.id}`,
          questionIndonesian: `Untuk pengalaman kerja di "${w.company}" (${w.role}), mohon informasikan bulan dan tahun mulai serta bulan dan tahun selesai (atau apakah masih bekerja di sana).`,
          reason: `Work entry "${w.company}" is missing exact month/year dates.`,
        });
      }
      if (w.responsibilities.length === 0 && w.achievements.length === 0) {
        missingQuestions.push({
          field: `work.${w.id}.duties`,
          severity: 'recommended',
          questionId: `work_duties_${w.id}`,
          questionIndonesian: `Selama bekerja sebagai ${w.role} di "${w.company}", tugas utama dan pencapaian terukur (angka/target/jumlah tim/proyek) apa saja yang pernah Anda kerjakan?`,
          reason: `Work entry "${w.company}" lacks responsibilities or achievements.`,
        });
      }
    }
  } else if (
    profile.target.applicationType === 'experienced' ||
    profile.target.applicationType === 'career_change'
  ) {
    missingQuestions.push({
      field: 'work',
      severity: 'required',
      questionId: 'work_history',
      questionIndonesian:
        'Karena target lamaran Anda untuk jalur berpengalaman/pindah karier, mohon kirimkan daftar pengalaman kerja Anda (nama perusahaan, jabatan, bulan/tahun masuk-keluar, dan tugas utama).',
      reason: 'Experienced/career_change order has zero work entries.',
    });
  }

  // 4. Timeline audit
  const eduTimeline = auditTimeline(
    profile.education.map((e) => ({
      label: e.institution,
      startDate: e.startDate,
      endDate: e.endDate,
    })),
    'education',
    country,
    profile.identity.dateOfBirth
  );
  const workTimeline = auditTimeline(
    profile.work.map((w) => ({
      label: `${w.company} (${w.role})`,
      startDate: w.startDate,
      endDate: w.endDate,
    })),
    'work',
    country,
    profile.identity.dateOfBirth
  );
  const timelineIssues = [...eduTimeline, ...workTimeline];

  const hasRequiredMissing = missingQuestions.some((q) => q.severity === 'required');
  const hasTimelineErrors = timelineIssues.some((t) => t.severity === 'error');

  return {
    valid: !hasRequiredMissing && !hasTimelineErrors,
    readyForDrafting: !hasRequiredMissing && !hasTimelineErrors,
    missingQuestions,
    timelineIssues,
    warnings,
    calculatedAge,
  };
}

export function formatMissingReportIndonesian(check: ProfileCheckResult): string {
  if (check.missingQuestions.length === 0 && check.timelineIssues.length === 0) {
    return 'Profil lengkap dan konsisten. Tidak ada informasi tambahan yang perlu ditanyakan ke pelanggan.';
  }
  const lines: string[] = [];
  if (check.missingQuestions.length > 0) {
    lines.push('Halo Kak, terima kasih sudah mengirimkan datanya. Agar CV sesuai standar negara tujuan dan akurat, kami mohon konfirmasi beberapa hal berikut ya:');
    check.missingQuestions.forEach((q, idx) => {
      const tag = q.severity === 'required' ? '[Wajib]' : '[Disarankan]';
      lines.push(`${idx + 1}. ${tag} ${q.questionIndonesian}`);
    });
  }
  if (check.timelineIssues.length > 0) {
    lines.push('\nCatatan Konsistensi Kronologi (untuk dicek operator):');
    for (const issue of check.timelineIssues) {
      lines.push(`- [${issue.severity.toUpperCase()}] ${issue.message}`);
    }
  }
  return lines.join('\n');
}
