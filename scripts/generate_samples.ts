import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { CVWorkflow } from '../src/core/workflow.js';

/**
 * Pure Node PNG generator (300x400 3:4 formal portrait placeholder with subtle collar silhouette)
 * so sample orders have valid 300x400px PNG files without needing external image downloads.
 */
function createPortraitPng(outPath: string, bgRgb: [number, number, number]) {
  const width = 300;
  const height = 400;
  const raw = Buffer.alloc((width * 4 + 1) * height);

  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 4;
      const dx = (x - width / 2) / 56;
      const dyHead = (y - 135) / 68;
      const inHead = dx * dx + dyHead * dyHead <= 1;
      const dxShoulders = (x - width / 2) / 115;
      const dyShoulders = (y - 365) / 145;
      const inShoulders = y >= 230 && dxShoulders * dxShoulders + dyShoulders * dyShoulders <= 1;

      if (inShoulders) {
        // Dark suit silhouette
        raw[px] = 30;
        raw[px + 1] = 41;
        raw[px + 2] = 59;
        raw[px + 3] = 255;
      } else if (inHead) {
        // Warm neutral portrait tone
        raw[px] = 212;
        raw[px + 1] = 176;
        raw[px + 2] = 148;
        raw[px + 3] = 255;
      } else {
        raw[px] = bgRgb[0];
        raw[px + 1] = bgRgb[1];
        raw[px + 2] = bgRgb[2];
        raw[px + 3] = 255;
      }
    }
  }

  function crc32(buf: Buffer): number {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function chunk(type: string, data: Buffer): Buffer {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, png);
}

async function createSampleOldCvDocx(outPath: string) {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ children: [new TextRun({ text: 'CURRICULUM VITAE (LAMA)', bold: true, size: 28 })] }),
          new Paragraph({ children: [new TextRun('Nama Lengkap: Andi Pratama')] }),
          new Paragraph({ children: [new TextRun('Email: andi.pratama.fictional@example.com')] }),
          new Paragraph({ children: [new TextRun('No HP: +6281234567001')] }),
          new Paragraph({ children: [new TextRun('Pendidikan: SMK Negeri 2 Bandung Jurusan Teknik Kendaraan Ringan (2013-2016)')] }),
          new Paragraph({ children: [new TextRun('Pengalaman: PT Nusantara Motor Bandung sebagai Mekanik Servis Berkala (2016-2021)')] }),
          new Paragraph({ children: [new TextRun('Pengalaman: PT Karya Jaya Otomotif sebagai Teknisi Senior (2021-sekarang)')] }),
          new Paragraph({ children: [new TextRun('Sertifikat: JLPT N4 (Desember 2024), SSW Bidang Perawatan Mobil (2025)')] }),
        ],
      },
    ],
  });
  const buf = await Packer.toBuffer(doc);
  fs.writeFileSync(outPath, buf);
}

async function setupSampleFolders() {
  // 1. Japan messy WhatsApp + DOCX + photo
  const jpDir = path.resolve('samples/japan_intake');
  fs.mkdirSync(jpDir, { recursive: true });
  createPortraitPng(path.join(jpDir, 'photo_formal.png'), [226, 236, 245]);
  await createSampleOldCvDocx(path.join(jpDir, 'old_cv.docx'));

  fs.writeFileSync(
    path.join(jpDir, 'whatsapp_chat.txt'),
    [
      'Halo kak, saya mau pesan CV Jepang (Rirekisho & Shokumu Keirekisho) untuk SSW otomotif ya.',
      'Nama: Andi Pratama',
      'Furigana: アンディ プラタマ',
      'TTL: Bandung, 14 Mei 1998',
      'No HP: +6281234567001',
      'Email: andi.pratama.fictional@example.com',
      'Alamat: Jl. Soekarno Hatta No. 112, Bandung, Jawa Barat 40286',
      'JLPT N4',
      'Keahlian: Servis berkala, diagnosa mesin OBD-II, overhaul rem, inspeksi kendaraan',
      'Target Role: Mekanik Perawatan Kendaraan (SSW)',
      'Target Company: Tokai Auto Service Co., Ltd.',
    ].join('\n'),
    'utf8'
  );

  fs.writeFileSync(
    path.join(jpDir, 'metadata.json'),
    JSON.stringify(
      {
        orderId: 'ORD-SAMPLE-JP-001',
        customerName: 'Andi Pratama',
        whatsappNumber: '+6281234567001',
        targetCountry: 'japan',
        applicationType: 'ssw_tokutei_ginou',
        targetRole: '自動車整備士（特定技能）',
        targetCompany: '東海オートサービス株式会社',
        deadline: '2026-12-28',
        packageNotes: 'Sample messy WhatsApp Indonesian intake + DOCX attachment + formal photo',
        options: {
          japanSubmissionDate: '2026-12-15',
          japanGender: '',
          japanRequests: '貴社の規定に従います。',
        },
        profile: {
          identity: {
            fullName: 'Andi Pratama',
            firstName: 'Andi',
            lastName: 'Pratama',
            furigana: 'アンディ プラタマ',
            dateOfBirth: '1998-05-14',
            nationality: 'Indonesia',
          },
          contact: {
            phone: '+6281234567001',
            whatsapp: '+6281234567001',
            email: 'andi.pratama.fictional@example.com',
            postalCode: '40286',
            address: 'インドネシア共和国 西ジャワ州 バンドン市 スカルノハッタ通り112番地',
            city: 'Bandung',
            country: 'Indonesia',
          },
          education: [
            {
              id: 'edu_1',
              institution: 'インドネシア国立第2バンドン職業高等学校（SMK Negeri 2 Bandung）',
              major: '自動車整備科',
              startDate: '2013-07',
              endDate: '2016-05',
              status: 'graduated',
              sourceRef: 'old_cv.docx',
            },
          ],
          work: [
            {
              id: 'work_1',
              company: 'PT Nusantara Motor Bandung',
              industry: '自動車販売・整備業',
              location: 'Bandung, Indonesia',
              role: '自動車整備士（定期点検担当）',
              employmentType: '正社員',
              startDate: '2016-07',
              endDate: '2021-03',
              responsibilities: [
                '乗用車の定期点検およびオイル・ブレーキ部品の交換作業',
                'OBD-II診断機を用いた故障診断および整備記録の作成',
              ],
              achievements: ['月平均85台の定期点検を無事故で完了'],
              sourceRef: 'old_cv.docx',
            },
            {
              id: 'work_2',
              company: 'PT Karya Jaya Otomotif',
              industry: '自動車整備・車検サービス',
              location: 'Bandung, Indonesia',
              role: 'シニア整備士',
              employmentType: '正社員',
              startDate: '2021-04',
              endDate: 'present',
              responsibilities: [
                'エンジン・ブレーキ系統の分解整備および納車前最終検査',
                '新人整備士3名への安全作業手順指導',
              ],
              achievements: ['再整備率を前年比18%削減'],
              sourceRef: 'old_cv.docx',
            },
          ],
          languages: [
            { language: 'Japanese', level: 'JLPT N4', dateObtained: '2024-12', sourceRef: 'old_cv.docx' },
            { language: 'Indonesian', level: 'Native', sourceRef: 'profile' },
          ],
          certifications: [
            {
              name: '特定技能1号 自動車整備分野 評価試験',
              issuer: '一般社団法人日本自動車整備振興会連合会',
              dateObtained: '2025-02',
              sourceRef: 'old_cv.docx',
            },
          ],
          skills: {
            technical: ['定期点検・車検整備', 'OBD-II故障診断', 'ブレーキ・足回り整備'],
            tools: ['OBD-IIスキャナー', '油圧リフト', 'トルクレンチ'],
            soft: ['安全確認徹底', '後輩指導'],
            other: [],
          },
          target: {
            country: 'japan',
            applicationType: 'ssw_tokutei_ginou',
            targetRole: '自動車整備士（特定技能）',
            targetCompany: '東海オートサービス株式会社',
            motivationNotes:
              '8年以上の自動車整備実務経験と特定技能試験合格で培った知識を活かし、日本の高い安全基準のもとで貴社の整備品質向上に貢献したく志望いたしました。',
          },
        },
      },
      null,
      2
    ),
    'utf8'
  );

  // 2. Korea intake
  const krDir = path.resolve('samples/korea_intake');
  fs.mkdirSync(krDir, { recursive: true });
  createPortraitPng(path.join(krDir, 'photo_formal.png'), [238, 242, 246]);
  fs.writeFileSync(
    path.join(krDir, 'metadata.json'),
    JSON.stringify(
      {
        orderId: 'ORD-SAMPLE-KR-001',
        customerName: 'Siti Rahmawati',
        whatsappNumber: '+6281398765002',
        targetCountry: 'korea',
        applicationType: 'experienced',
        targetRole: '품질관리 (Quality Control)',
        targetCompany: '한빛정밀(주)',
        deadline: '2026-12-30',
        options: {
          koreaBlindMode: false,
          koreaIncludePhoto: true,
          koreaIncludeDob: true,
          koreaIncludeJagisogaeseo: true,
          koreaJagisogaeseoPrompts: [
            { prompt: '1. 지원동기 및 직무 역량', maxChars: 600 },
            { prompt: '2. 주요 경력 및 성과', maxChars: 700 },
            { prompt: '3. 입사 후 포부', maxChars: 500 },
          ],
        },
        profile: {
          identity: {
            fullName: 'Siti Rahmawati',
            firstName: 'Siti',
            lastName: 'Rahmawati',
            hangulName: '시티 라흐마와티',
            dateOfBirth: '1997-09-22',
            nationality: '인도네시아',
          },
          contact: {
            phone: '+6281398765002',
            email: 'siti.rahmawati.fictional@example.com',
            address: '인도네시아 서자바주 브카시시 산업단지로 45',
            city: 'Bekasi',
          },
          education: [
            {
              id: 'kr_edu_1',
              institution: '가자마다 대학교 (Universitas Gadjah Mada)',
              degree: '공학사',
              major: '산업공학과',
              startDate: '2015-08',
              endDate: '2019-07',
              status: 'graduated',
              sourceRef: 'intake_profile',
            },
          ],
          work: [
            {
              id: 'kr_work_1',
              company: 'PT Mitra Elektronika Cikarang',
              role: '품질관리(QC) 엔지니어',
              startDate: '2020-02',
              endDate: 'present',
              responsibilities: [
                '전자부품 입출고 품질검사 및 통계적 공정관리(SPC) 운영',
                '불량 원인 분석(5-Why) 및 월간 품질 리포트 작성',
              ],
              achievements: ['공정 불량률 2.4%에서 1.3%로 개선 (2024년)'],
              sourceRef: 'intake_profile',
            },
          ],
          languages: [
            {
              language: '한국어',
              level: 'TOPIK II 4급',
              scoreOrDetail: '168점',
              dateObtained: '2025-04',
              sourceRef: 'intake_profile',
            },
            {
              language: '영어',
              level: 'TOEIC 780',
              dateObtained: '2024-06',
              sourceRef: 'intake_profile',
            },
          ],
          certifications: [
            {
              name: 'ISO 9001 내부심사원 자격',
              issuer: 'TÜV Rheinland Indonesia',
              dateObtained: '2023-11',
              sourceRef: 'intake_profile',
            },
          ],
          skills: {
            technical: ['통계적 공정관리(SPC)', '품질검사(IQC/OQC)', 'ISO 9001 문서관리'],
            tools: ['Minitab', 'Excel', 'ERP'],
            soft: ['꼼꼼한 데이터 분석', '부서 간 협업'],
            other: [],
          },
          awards: [
            {
              title: '사내 품질개선 우수사원상',
              issuer: 'PT Mitra Elektronika Cikarang',
              date: '2024-12',
              description: '라인 불량률 감소 프로젝트 기여',
              sourceRef: 'intake_profile',
            },
          ],
          target: {
            country: 'korea',
            applicationType: 'experienced',
            targetRole: '품질관리 (Quality Control)',
            targetCompany: '한빛정밀(주)',
            motivationNotes:
              '산업공학 전공과 5년간의 전자부품 품질관리 실무 경험, 그리고 TOPIK 4급의 한국어 소통 능력을 바탕으로 한빛정밀(주)의 정밀 제조 품질 향상에 기여하고자 합니다.',
          },
        },
      },
      null,
      2
    ),
    'utf8'
  );

  // 3. Germany intake
  const deDir = path.resolve('samples/germany_intake');
  fs.mkdirSync(deDir, { recursive: true });
  fs.writeFileSync(
    path.join(deDir, 'metadata.json'),
    JSON.stringify(
      {
        orderId: 'ORD-SAMPLE-DE-001',
        customerName: 'Rizky Nugroho',
        whatsappNumber: '+6281511223003',
        targetCountry: 'germany',
        applicationType: 'ausbildung',
        targetRole: 'Ausbildung zum Mechatroniker',
        targetCompany: 'Müller Automatisierungstechnik GmbH',
        deadline: '2026-12-29',
        options: {
          germanyIncludePhoto: false,
          germanyIncludeDob: false,
          germanyIncludePlaceOfBirth: false,
          germanyIncludeNationality: false,
          germanyIncludeAnschreiben: true,
          germanyDrivingLicense: 'Klasse B (indonesischer Führerschein)',
          germanySignaturePlace: 'Semarang',
          germanySignatureDate: '2026-12-15',
        },
        profile: {
          identity: {
            fullName: 'Rizky Nugroho',
            firstName: 'Rizky',
            lastName: 'Nugroho',
            dateOfBirth: '2001-03-19',
            placeOfBirth: 'Semarang',
            nationality: 'Indonesisch',
          },
          contact: {
            phone: '+6281511223003',
            email: 'rizky.nugroho.fictional@example.com',
            postalCode: '50275',
            address: 'Jl. Prof. Soedarto 18',
            city: 'Semarang',
          },
          education: [
            {
              id: 'de_edu_1',
              institution: 'Politeknik Negeri Semarang',
              location: 'Semarang, Indonesien',
              degree: 'Diploma III (D3)',
              major: 'Elektrotechnik / Automatisierung',
              startDate: '2019-09',
              endDate: '2022-08',
              status: 'graduated',
              gpa: '3,62 / 4,00',
              sourceRef: 'intake_profile',
            },
          ],
          work: [
            {
              id: 'de_work_1',
              company: 'PT Sinar Industri Jawa',
              location: 'Semarang, Indonesien',
              role: 'Techniker für Anlagenwartung',
              startDate: '2022-10',
              endDate: 'present',
              responsibilities: [
                'Durchführung vorbeugender Wartung an SPS-gesteuerten Förderanlagen',
                'Fehlersuche an elektrischen Schaltkreisen und Sensoren nach Schaltplan',
                'Dokumentation von Wartungsprotokollen im internen Instandhaltungssystem',
              ],
              achievements: ['Reduzierung ungeplanter Stillstandszeiten um 14 % im Jahr 2024'],
              sourceRef: 'intake_profile',
            },
          ],
          furtherTraining: [
            {
              id: 'de_train_1',
              institution: 'Goethe-Institut Jakarta',
              degree: 'Deutsch-Intensivkurs B1–B2',
              startDate: '2025-01',
              endDate: '2026-02',
              status: 'graduated',
              sourceRef: 'intake_profile',
            },
          ],
          languages: [
            { language: 'Indonesisch', level: 'Muttersprache', sourceRef: 'intake_profile' },
            { language: 'Deutsch', level: 'B2 (Goethe-Zertifikat B2)', sourceRef: 'intake_profile' },
            { language: 'Englisch', level: 'B1', sourceRef: 'intake_profile' },
          ],
          skills: {
            technical: ['SPS-Grundlagen (Siemens TIA Portal)', 'Schaltplanlesen', 'Messtechnik'],
            tools: ['AutoCAD Electrical', 'Multimeter', 'MS Office'],
            soft: ['Teamfähigkeit', 'Zuverlässigkeit'],
            other: [],
          },
          interests: ['Robotik-Bastelprojekte', 'Ausdauersport'],
          target: {
            country: 'germany',
            applicationType: 'ausbildung',
            targetRole: 'Ausbildung zum Mechatroniker',
            targetCompany: 'Müller Automatisierungstechnik GmbH',
            targetCompanyAddress: 'Industriestraße 24\n70565 Stuttgart\nDeutschland',
            motivationNotes:
              'Mit meinem abgeschlossenen Studium der Elektrotechnik, zweijähriger Praxiserfahrung in der Anlagenwartung und meinem Goethe-Zertifikat B2 möchte ich meine Kenntnisse im deutschen dualen Ausbildungssystem gezielt als Mechatroniker einbringen.',
          },
        },
      },
      null,
      2
    ),
    'utf8'
  );

  // 4. English US Letter ATS Resume intake
  const enDir = path.resolve('samples/english_intake');
  fs.mkdirSync(enDir, { recursive: true });
  fs.writeFileSync(
    path.join(enDir, 'metadata.json'),
    JSON.stringify(
      {
        orderId: 'ORD-SAMPLE-EN-001',
        customerName: 'Nadia Kusuma',
        whatsappNumber: '+6281644556004',
        targetCountry: 'english',
        applicationType: 'experienced',
        targetRole: 'Backend Software Engineer',
        targetCompany: 'Northstar Logistics Inc.',
        deadline: '2026-12-31',
        options: {
          englishPageSize: 'letter',
          englishExperiencedTwoPage: false,
        },
        jobDescription:
          'Seeking Backend Software Engineer experienced with TypeScript, Node.js, PostgreSQL, REST APIs, and distributed queue processing.',
        profile: {
          identity: {
            fullName: 'Nadia Kusuma',
            firstName: 'Nadia',
            lastName: 'Kusuma',
          },
          contact: {
            phone: '+62 816-4455-6004',
            email: 'nadia.kusuma.fictional@example.com',
            city: 'Jakarta, Indonesia',
            linkedin: 'linkedin.com/in/nadia-kusuma-fictional',
          },
          education: [
            {
              id: 'en_edu_1',
              institution: 'Institut Teknologi Bandung',
              location: 'Bandung, Indonesia',
              degree: 'B.Sc.',
              major: 'Informatics Engineering',
              startDate: '2016-08',
              endDate: '2020-07',
              status: 'graduated',
              gpa: '3.74/4.00',
              sourceRef: 'intake_profile',
            },
          ],
          work: [
            {
              id: 'en_work_1',
              company: 'PT Logistik Cerdas Nusantara',
              location: 'Jakarta, Indonesia',
              role: 'Backend Software Engineer',
              startDate: '2022-03',
              endDate: 'present',
              responsibilities: [
                'Architected REST APIs in TypeScript and Node.js backed by PostgreSQL for shipment tracking',
                'Implemented asynchronous order webhook workers processing 120,000 daily parcel events',
              ],
              achievements: [
                'Reduced p95 shipment-status API latency by 42% (from 310ms to 180ms) via SQL index tuning',
                'Maintained 99.95% service uptime across 18 months of production releases',
              ],
              sourceRef: 'intake_profile',
            },
            {
              id: 'en_work_2',
              company: 'PT Solusi Niaga Digital',
              location: 'Jakarta, Indonesia',
              role: 'Junior Backend Developer',
              startDate: '2020-09',
              endDate: '2022-02',
              responsibilities: [
                'Built inventory reconciliation endpoints and automated integration test suites',
              ],
              achievements: [
                'Automated nightly warehouse stock sync, saving 6 hours of manual operations per week',
              ],
              sourceRef: 'intake_profile',
            },
          ],
          languages: [
            { language: 'English', level: 'IELTS 7.5 (Fluent)', sourceRef: 'intake_profile' },
            { language: 'Indonesian', level: 'Native', sourceRef: 'intake_profile' },
          ],
          certifications: [
            { name: 'AWS Certified Developer – Associate', dateObtained: '2024-05', sourceRef: 'intake_profile' },
          ],
          skills: {
            technical: ['TypeScript', 'Node.js', 'PostgreSQL', 'REST APIs', 'SQL Optimization', 'Docker'],
            tools: ['Git', 'Redis', 'Playwright', 'GitHub Actions'],
            soft: [],
            other: [],
          },
          projects: [
            {
              name: 'Open Freight Webhook Validator',
              startDate: '2024-01',
              endDate: '2024-04',
              description: 'CLI verification harness for validating carrier webhook payloads against JSON Schema.',
              outcomes: ['Adopted by 4 internal logistics integrations to catch schema drift before deploy'],
              sourceRef: 'intake_profile',
            },
          ],
          target: {
            country: 'english',
            applicationType: 'experienced',
            targetRole: 'Backend Software Engineer',
            targetCompany: 'Northstar Logistics Inc.',
            motivationNotes:
              'Backend Software Engineer with 4+ years building high-throughput TypeScript, Node.js, and PostgreSQL logistics APIs and distributed event pipelines.',
          },
        },
      },
      null,
      2
    ),
    'utf8'
  );
}

async function runSamplePipeline() {
  await setupSampleFolders();

  const wf = new CVWorkflow();
  const sampleOutputsDir = path.resolve('samples/outputs');
  fs.mkdirSync(sampleOutputsDir, { recursive: true });

  const sampleDirs = [
    'samples/japan_intake',
    'samples/korea_intake',
    'samples/germany_intake',
    'samples/english_intake',
  ];

  try {
    for (const dir of sampleDirs) {
      const intakeRes = await wf.intake(dir);
      const checkRes = wf.check(intakeRes.order.id);
      await wf.draft(intakeRes.order.id, { noAi: true });
      await wf.render(intakeRes.order.id);
      const qaRes = await wf.qa(intakeRes.order.id);
      const delivRes = wf.deliver(intakeRes.order.id);

      const countryDir = path.join(sampleOutputsDir, intakeRes.order.targetCountry);
      fs.mkdirSync(countryDir, { recursive: true });
      for (const f of delivRes.files) {
        fs.copyFileSync(f, path.join(countryDir, path.basename(f)));
      }
      console.log(
        `Sample ${intakeRes.order.id} (${intakeRes.order.targetCountry}): checkReady=${checkRes.check.readyForDrafting}, qaPassed=${qaRes.passed}, delivered=${delivRes.files.map((f) => path.basename(f)).join(', ')}`
      );
    }
  } finally {
    wf.close();
  }
}

runSamplePipeline().catch((err) => {
  console.error(err);
  process.exit(1);
});
