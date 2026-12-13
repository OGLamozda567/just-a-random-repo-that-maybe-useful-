export type CountryCode = 'japan' | 'korea' | 'germany' | 'english';

export type OrderStatus =
  | 'intake'
  | 'awaiting_info'
  | 'drafting'
  | 'operator_review'
  | 'delivered'
  | 'revision_requested'
  | 'redelivered'
  | 'closed';

export type DocumentType =
  | 'rirekisho'
  | 'shokumu_keirekisho'
  | 'iryeokseo'
  | 'jagisogaeseo'
  | 'lebenslauf'
  | 'anschreiben'
  | 'resume';

export type ApplicationType =
  | 'internship'
  | 'ssw_tokutei_ginou'
  | 'ausbildung'
  | 'entry_level'
  | 'experienced'
  | 'career_change'
  | 'study'
  | 'general';

export interface EducationEntry {
  id: string;
  institution: string;
  location?: string;
  degree?: string;
  major?: string;
  startDate?: string; // YYYY-MM or YYYY
  endDate?: string; // YYYY-MM or YYYY or 'present'
  status?: 'graduated' | 'enrolled' | 'expected' | 'dropped_out';
  gpa?: string;
  notes?: string;
  sourceRef?: string;
}

export interface WorkEntry {
  id: string;
  company: string;
  industry?: string;
  location?: string;
  role: string;
  employmentType?: string; // full-time, internship, part-time, contract
  startDate?: string; // YYYY-MM
  endDate?: string; // YYYY-MM or 'present'
  responsibilities: string[];
  achievements: string[];
  leavingReason?: string;
  sourceRef?: string;
}

export interface LanguageEntry {
  language: string;
  level: string; // e.g., JLPT N3, TOPIK 4, CEFR B2, IELTS 7.0, Native
  scoreOrDetail?: string;
  dateObtained?: string; // YYYY-MM
  sourceRef?: string;
}

export interface CertificationEntry {
  name: string;
  issuer?: string;
  dateObtained?: string; // YYYY-MM
  scoreOrGrade?: string;
  sourceRef?: string;
}

export interface AwardEntry {
  title: string;
  issuer?: string;
  date?: string; // YYYY-MM
  description?: string;
  sourceRef?: string;
}

export interface ProjectEntry {
  name: string;
  role?: string;
  startDate?: string;
  endDate?: string;
  description: string;
  outcomes?: string[];
  sourceRef?: string;
}

export interface ReferenceEntry {
  name: string;
  title?: string;
  organization?: string;
  contact?: string;
  sourceRef?: string;
}

export interface PhotoMeta {
  path?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  aspectRatio?: number;
  isFormalIdStyle?: boolean;
}

export interface CountryOptions {
  // Japan
  japanGender?: string; // blank by default unless explicitly requested
  japanSubmissionDate?: string; // YYYY-MM-DD, defaults to today
  japanRequests?: string;

  // Korea
  koreaBlindMode?: boolean;
  koreaIncludePhoto?: boolean;
  koreaIncludeDob?: boolean;
  koreaIncludeJagisogaeseo?: boolean;
  koreaMilitaryService?: string; // only if customer explicitly provided & relevant
  koreaJagisogaeseoPrompts?: Array<{
    prompt: string;
    maxChars: number;
  }>;

  // Germany
  germanyIncludePhoto?: boolean; // off by default per spec
  germanyIncludeDob?: boolean; // off by default per spec
  germanyIncludePlaceOfBirth?: boolean; // off by default per spec
  germanyIncludeNationality?: boolean; // off by default per spec
  germanyIncludeSignature?: boolean;
  germanySignaturePlace?: string;
  germanySignatureDate?: string;
  germanySignatureImagePath?: string;
  germanyIncludeAnschreiben?: boolean;
  germanyDrivingLicense?: string;

  // English
  englishPageSize?: 'letter' | 'a4';
  englishIsAcademicCv?: boolean;
  englishExperiencedTwoPage?: boolean;
}

export interface CanonicalProfile {
  schemaVersion: '1.0';
  identity: {
    fullName: string;
    firstName: string;
    lastName: string;
    furigana?: string;
    hangulName?: string;
    dateOfBirth?: string; // YYYY-MM-DD
    placeOfBirth?: string;
    nationality?: string;
    gender?: string; // only populated if explicitly requested
  };
  contact: {
    phone?: string;
    whatsapp?: string;
    email?: string;
    postalCode?: string;
    address?: string;
    city?: string;
    country?: string;
    linkedin?: string;
    portfolio?: string;
  };
  photo?: PhotoMeta;
  education: EducationEntry[];
  work: WorkEntry[];
  furtherTraining?: EducationEntry[]; // Weiterbildung / vocational courses
  skills: {
    technical: string[];
    tools: string[];
    soft: string[];
    other: string[];
  };
  languages: LanguageEntry[];
  certifications: CertificationEntry[];
  awards: AwardEntry[];
  projects: ProjectEntry[];
  references: ReferenceEntry[]; // only if supplied
  interests?: string[];
  target: {
    country: CountryCode;
    applicationType: ApplicationType;
    targetRole?: string;
    targetCompany?: string;
    targetCompanyAddress?: string;
    targetContactPerson?: string;
    jobDescription?: string;
    motivationNotes?: string;
  };
  options: CountryOptions;
  notes: string[];
  sourceTraces: Record<string, string>;
}

export interface IntakeMetadata {
  orderId?: string;
  customerName: string;
  whatsappNumber?: string;
  targetCountry: CountryCode;
  targetRole?: string;
  targetCompany?: string;
  applicationType?: ApplicationType;
  deadline?: string; // YYYY-MM-DD
  packageNotes?: string;
  jobDescription?: string;
  options?: CountryOptions;
}

export interface MissingInfoQuestion {
  field: string;
  severity: 'required' | 'recommended';
  questionId: string;
  questionIndonesian: string;
  reason: string;
}

export interface TimelineIssue {
  section: 'education' | 'work' | 'overall';
  type: 'gap' | 'overlap' | 'order' | 'missing_date' | 'future_date' | 'age_mismatch';
  severity: 'error' | 'warning';
  message: string;
  entries?: string[];
}

export interface ProfileCheckResult {
  valid: boolean;
  readyForDrafting: boolean;
  missingQuestions: MissingInfoQuestion[];
  timelineIssues: TimelineIssue[];
  warnings: string[];
  calculatedAge?: number;
}

export interface SourceTraceItem {
  targetField: string;
  claimText: string;
  sourceRef: string;
  verified: boolean;
}

export interface DraftContentEnvelope {
  country: CountryCode;
  documentType: DocumentType;
  promptVersion: string;
  generatedAt: string;
  aiMode: 'gemini' | 'openai_compatible' | 'no_ai';
  modelUsed?: string;
  content: Record<string, unknown>;
  sourceTrace: SourceTraceItem[];
  inferredFlags: string[];
}

export interface QACheckItem {
  name: string;
  passed: boolean;
  severity: 'critical' | 'warning' | 'info';
  details: string;
}

export interface QAReport {
  orderId: string;
  documentType: DocumentType;
  version: number;
  passed: boolean;
  criticalFailures: number;
  warnings: number;
  checks: QACheckItem[];
  pageCount: number;
  expectedPageSize: 'A4' | 'Letter';
  actualPageSize?: string;
  embeddedFonts: string[];
  extractedTextSample: string;
  thumbnailPaths: string[];
  characterCounts?: Array<{ section: string; count: number; limit: number }>;
  untracedStatements: string[];
  checkedAt: string;
}

export interface ClientRecord {
  id: string;
  fullName: string;
  whatsappNumber?: string;
  email?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrderRecord {
  id: string;
  clientId: string;
  customerName: string;
  targetCountry: CountryCode;
  applicationType: ApplicationType;
  targetRole?: string;
  targetCompany?: string;
  deadline?: string;
  status: OrderStatus;
  packageNotes?: string;
  workspaceDir: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentRecord {
  id: string;
  orderId: string;
  documentType: DocumentType;
  version: number;
  promptVersion: string;
  aiMode: string;
  draftJsonPath: string;
  htmlPath?: string;
  pdfPath?: string;
  docxPath?: string;
  qaReportPath?: string;
  qaPassed?: boolean;
  isDelivered: boolean;
  createdAt: string;
}

export interface RevisionRecord {
  id: string;
  orderId: string;
  documentType: DocumentType;
  fromVersion: number | null;
  toVersion: number;
  requestedBy: 'operator' | 'customer' | 'system';
  reason: string;
  diffSummary: string;
  createdAt: string;
}
