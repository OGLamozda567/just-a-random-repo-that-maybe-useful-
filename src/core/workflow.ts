import fs from 'node:fs';
import path from 'node:path';
import { generateDraftEnvelope, type DraftGenerationOptions } from './ai.js';
import { CVDatabase } from './db.js';
import { parseIntakeInput } from './intake.js';
import { runQASuite } from './qa.js';
import { renderDocumentVersion } from './renderer.js';
import type {
  CanonicalProfile,
  CountryCode,
  DocumentRecord,
  DocumentType,
  DraftContentEnvelope,
  OrderRecord,
  OrderStatus,
  ProfileCheckResult,
  QAReport,
} from './schema.js';
import { formatMissingReportIndonesian, validateProfile } from './validator.js';

export function getRequiredDocumentTypes(profile: CanonicalProfile): DocumentType[] {
  const c = profile.target.country;
  if (c === 'japan') {
    return ['rirekisho', 'shokumu_keirekisho'];
  }
  if (c === 'korea') {
    return profile.options.koreaIncludeJagisogaeseo
      ? ['iryeokseo', 'jagisogaeseo']
      : ['iryeokseo'];
  }
  if (c === 'germany') {
    return profile.options.germanyIncludeAnschreiben
      ? ['lebenslauf', 'anschreiben']
      : ['lebenslauf'];
  }
  return ['resume'];
}

function summarizeJsonDiff(
  prevObj: Record<string, unknown> | null,
  nextObj: Record<string, unknown>
): string {
  if (!prevObj) return 'Initial draft created (v1).';
  const allKeys = new Set([...Object.keys(prevObj), ...Object.keys(nextObj)]);
  const changed: string[] = [];
  for (const key of allKeys) {
    if (JSON.stringify(prevObj[key]) !== JSON.stringify(nextObj[key])) {
      changed.push(key);
    }
  }
  if (changed.length === 0) return 'Regenerated with identical content fields.';
  return `Modified fields: ${changed.join(', ')}`;
}

export class CVWorkflow {
  public readonly db: CVDatabase;
  public readonly ordersRootDir: string;

  constructor(options?: { dbPath?: string; ordersRootDir?: string }) {
    this.db = new CVDatabase(options?.dbPath);
    this.ordersRootDir = path.resolve(
      options?.ordersRootDir || process.env.CVTOOL_ORDERS_DIR || 'data/orders'
    );
    fs.mkdirSync(this.ordersRootDir, { recursive: true });
  }

  close() {
    this.db.close();
  }

  async intake(
    inputPath: string,
    overrides?: { orderId?: string; clientId?: string }
  ): Promise<{
    order: OrderRecord;
    profile: CanonicalProfile;
    check: ProfileCheckResult;
  }> {
    const bundle = await parseIntakeInput(inputPath);
    const orderId =
      overrides?.orderId ||
      bundle.metadata.orderId ||
      `ORD-${Date.now().toString(36).toUpperCase()}`;

    const clientSlug = (
      overrides?.clientId ||
      bundle.metadata.whatsappNumber ||
      bundle.profile.identity.fullName ||
      orderId
    )
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const clientId = `CLI-${clientSlug}`;

    this.db.upsertClient({
      id: clientId,
      fullName: bundle.profile.identity.fullName || bundle.metadata.customerName,
      whatsappNumber: bundle.metadata.whatsappNumber || bundle.profile.contact.whatsapp,
      email: bundle.profile.contact.email,
    });

    const workspaceDir = path.join(this.ordersRootDir, orderId);
    const intakeCopyDir = path.join(workspaceDir, 'intake');
    fs.mkdirSync(intakeCopyDir, { recursive: true });

    // Copy photo into workspace so deletion removes everything cleanly
    if (bundle.profile.photo?.path && fs.existsSync(bundle.profile.photo.path)) {
      const destPhoto = path.join(intakeCopyDir, path.basename(bundle.profile.photo.path));
      if (path.resolve(bundle.profile.photo.path) !== path.resolve(destPhoto)) {
        fs.copyFileSync(bundle.profile.photo.path, destPhoto);
      }
      bundle.profile.photo.path = destPhoto;
    }

    const check = validateProfile(bundle.profile);
    const initialStatus: OrderStatus = check.missingQuestions.some((q) => q.severity === 'required')
      ? 'awaiting_info'
      : 'intake';

    const order = this.db.createOrUpdateOrder({
      id: orderId,
      clientId,
      customerName: bundle.profile.identity.fullName || bundle.metadata.customerName,
      targetCountry: bundle.profile.target.country,
      applicationType: bundle.profile.target.applicationType,
      targetRole: bundle.profile.target.targetRole,
      targetCompany: bundle.profile.target.targetCompany,
      deadline: bundle.metadata.deadline,
      status: initialStatus,
      packageNotes: bundle.metadata.packageNotes,
      workspaceDir,
      profile: bundle.profile,
    });

    this.db.saveRawIntake({
      id: `INT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orderId,
      metadata: bundle.metadata,
      rawMessages: bundle.rawMessages,
      attachments: bundle.attachments.map((a) => ({
        filename: a.filename,
        kind: a.kind,
        roleGuess: a.roleGuess,
      })),
    });

    fs.writeFileSync(
      path.join(workspaceDir, 'profile.json'),
      JSON.stringify(bundle.profile, null, 2),
      'utf8'
    );

    this.db.logEvent(orderId, 'intake', {
      status: initialStatus,
      attachmentsCount: bundle.attachments.length,
    });

    return { order, profile: bundle.profile, check };
  }

  check(orderId: string): {
    order: OrderRecord;
    check: ProfileCheckResult;
    indonesianReport: string;
  } {
    const data = this.db.getOrder(orderId);
    if (!data) throw new Error(`Order not found: ${orderId}`);

    const check = validateProfile(data.profile);
    const indonesianReport = formatMissingReportIndonesian(check);

    if (
      (data.order.status === 'intake' || data.order.status === 'awaiting_info') &&
      check.readyForDrafting
    ) {
      this.db.updateOrderStatus(orderId, 'drafting');
      data.order.status = 'drafting';
    } else if (
      data.order.status === 'intake' &&
      check.missingQuestions.some((q) => q.severity === 'required')
    ) {
      this.db.updateOrderStatus(orderId, 'awaiting_info');
      data.order.status = 'awaiting_info';
    }

    this.db.logEvent(orderId, 'check', {
      readyForDrafting: check.readyForDrafting,
      missingCount: check.missingQuestions.length,
      timelineIssuesCount: check.timelineIssues.length,
    });

    return { order: data.order, check, indonesianReport };
  }

  async draft(
    orderId: string,
    opts: DraftGenerationOptions & {
      docType?: DocumentType;
      requestedBy?: 'operator' | 'customer' | 'system';
      reason?: string;
    } = {}
  ): Promise<{
    order: OrderRecord;
    documents: DocumentRecord[];
  }> {
    const data = this.db.getOrder(orderId);
    if (!data) throw new Error(`Order not found: ${orderId}`);

    const docTypes = opts.docType
      ? [opts.docType]
      : getRequiredDocumentTypes(data.profile);

    const draftsDir = path.join(data.order.workspaceDir, 'drafts');
    fs.mkdirSync(draftsDir, { recursive: true });

    const createdDocs: DocumentRecord[] = [];

    for (const dt of docTypes) {
      const prevDoc = this.db.getLatestDocument(orderId, dt);
      const prevEnvelope =
        prevDoc && fs.existsSync(prevDoc.draftJsonPath)
          ? (JSON.parse(fs.readFileSync(prevDoc.draftJsonPath, 'utf8')) as DraftContentEnvelope)
          : null;

      const nextVersion = this.db.getNextDocumentVersion(orderId, dt);
      const envelope = await generateDraftEnvelope(
        data.profile,
        data.profile.target.country,
        dt,
        opts
      );

      const draftPath = path.join(draftsDir, `${dt}_v${nextVersion}.json`);
      fs.writeFileSync(draftPath, JSON.stringify(envelope, null, 2), 'utf8');

      const docRec = this.db.createDocumentRecord({
        id: `DOC-${orderId}-${dt}-v${nextVersion}`,
        orderId,
        documentType: dt,
        version: nextVersion,
        promptVersion: envelope.promptVersion,
        aiMode: envelope.aiMode,
        draftJsonPath: draftPath,
      });

      const diffSummary = summarizeJsonDiff(prevEnvelope?.content ?? null, envelope.content);
      this.db.addRevision({
        id: `REV-${orderId}-${dt}-v${nextVersion}`,
        orderId,
        documentType: dt,
        fromVersion: prevDoc ? prevDoc.version : null,
        toVersion: nextVersion,
        requestedBy: opts.requestedBy || 'operator',
        reason: opts.reason || (prevDoc ? 'Regenerated draft' : 'Initial draft'),
        diffSummary,
      });

      createdDocs.push(docRec);
    }

    this.db.updateOrderStatus(orderId, 'operator_review');
    this.db.logEvent(orderId, 'draft', {
      docTypes,
      versions: createdDocs.map((d) => `${d.documentType}@v${d.version}`),
    });

    return {
      order: this.db.getOrder(orderId)!.order,
      documents: createdDocs,
    };
  }

  async render(
    orderId: string,
    opts?: { docType?: DocumentType; version?: number }
  ): Promise<{
    rendered: Array<{
      document: DocumentRecord;
      pdfPath: string;
      docxPath: string;
      htmlPath: string;
    }>;
  }> {
    const data = this.db.getOrder(orderId);
    if (!data) throw new Error(`Order not found: ${orderId}`);

    const targetTypes = opts?.docType
      ? [opts.docType]
      : getRequiredDocumentTypes(data.profile);

    const outDir = path.join(data.order.workspaceDir, 'rendered');
    fs.mkdirSync(outDir, { recursive: true });

    const rendered: Array<{
      document: DocumentRecord;
      pdfPath: string;
      docxPath: string;
      htmlPath: string;
    }> = [];

    for (const dt of targetTypes) {
      const doc = opts?.version
        ? this.db.getDocumentVersion(orderId, dt, opts.version)
        : this.db.getLatestDocument(orderId, dt);
      if (!doc) {
        throw new Error(`No draft found for order ${orderId}, docType ${dt}. Run draft first.`);
      }

      const envelope = JSON.parse(
        fs.readFileSync(doc.draftJsonPath, 'utf8')
      ) as DraftContentEnvelope;

      const res = await renderDocumentVersion({
        profile: data.profile,
        envelope,
        version: doc.version,
        outDir,
      });

      this.db.updateDocumentRenderedPaths(doc.id, {
        htmlPath: res.htmlPath,
        pdfPath: res.pdfPath,
        docxPath: res.docxPath,
      });

      rendered.push({
        document: this.db.getDocumentVersion(orderId, dt, doc.version)!,
        pdfPath: res.pdfPath,
        docxPath: res.docxPath,
        htmlPath: res.htmlPath,
      });
    }

    this.db.logEvent(orderId, 'render', {
      files: rendered.map((r) => ({
        docType: r.document.documentType,
        version: r.document.version,
        pdf: r.pdfPath,
        docx: r.docxPath,
      })),
    });

    return { rendered };
  }

  async qa(
    orderId: string,
    opts?: { docType?: DocumentType; version?: number }
  ): Promise<{
    passed: boolean;
    reports: QAReport[];
  }> {
    const data = this.db.getOrder(orderId);
    if (!data) throw new Error(`Order not found: ${orderId}`);

    const targetTypes = opts?.docType
      ? [opts.docType]
      : getRequiredDocumentTypes(data.profile);

    const qaDir = path.join(data.order.workspaceDir, 'qa');
    const previewDir = path.join(qaDir, 'previews');
    fs.mkdirSync(previewDir, { recursive: true });

    const reports: QAReport[] = [];

    for (const dt of targetTypes) {
      const doc = opts?.version
        ? this.db.getDocumentVersion(orderId, dt, opts.version)
        : this.db.getLatestDocument(orderId, dt);
      if (!doc || !doc.pdfPath || !doc.docxPath) {
        throw new Error(`Rendered PDF/DOCX not found for ${orderId} (${dt}). Run render first.`);
      }

      const envelope = JSON.parse(
        fs.readFileSync(doc.draftJsonPath, 'utf8')
      ) as DraftContentEnvelope;

      const report = await runQASuite({
        orderId,
        profile: data.profile,
        envelope,
        version: doc.version,
        pdfPath: doc.pdfPath,
        docxPath: doc.docxPath,
        previewDir,
      });

      const qaPath = path.join(qaDir, `${dt}_v${doc.version}_qa.json`);
      fs.writeFileSync(qaPath, JSON.stringify(report, null, 2), 'utf8');
      this.db.updateDocumentQA(doc.id, qaPath, report.passed);
      reports.push(report);
    }

    const allPassed = reports.every((r) => r.passed);
    this.db.logEvent(orderId, 'qa', {
      allPassed,
      summary: reports.map((r) => ({
        docType: r.documentType,
        version: r.version,
        passed: r.passed,
        criticalFailures: r.criticalFailures,
        warnings: r.warnings,
      })),
    });

    return { passed: allPassed, reports };
  }

  async revise(
    orderId: string,
    input: {
      reason: string;
      requestedBy?: 'customer' | 'operator';
      docType?: DocumentType;
      profilePatch?: Partial<CanonicalProfile>;
      aiOptions?: DraftGenerationOptions;
    }
  ): Promise<{
    order: OrderRecord;
    documents: DocumentRecord[];
  }> {
    const data = this.db.getOrder(orderId);
    if (!data) throw new Error(`Order not found: ${orderId}`);

    if (input.profilePatch) {
      const merged: CanonicalProfile = {
        ...data.profile,
        ...input.profilePatch,
        identity: { ...data.profile.identity, ...(input.profilePatch.identity || {}) },
        contact: { ...data.profile.contact, ...(input.profilePatch.contact || {}) },
        target: { ...data.profile.target, ...(input.profilePatch.target || {}) },
        options: { ...data.profile.options, ...(input.profilePatch.options || {}) },
      };
      this.db.updateOrderProfile(orderId, merged);
      fs.writeFileSync(
        path.join(data.order.workspaceDir, 'profile.json'),
        JSON.stringify(merged, null, 2),
        'utf8'
      );
    }

    this.db.updateOrderStatus(orderId, 'revision_requested');
    this.db.logEvent(orderId, 'revision_requested', {
      requestedBy: input.requestedBy || 'customer',
      reason: input.reason,
    });

    const drafted = await this.draft(orderId, {
      ...(input.aiOptions || { noAi: true }),
      docType: input.docType,
      requestedBy: input.requestedBy || 'customer',
      reason: input.reason,
    });

    await this.render(orderId, { docType: input.docType });
    await this.qa(orderId, { docType: input.docType });

    return {
      order: this.db.getOrder(orderId)!.order,
      documents: drafted.documents.map(
        (d) => this.db.getDocumentVersion(orderId, d.documentType, d.version)!
      ),
    };
  }

  deliver(
    orderId: string,
    opts?: { force?: boolean }
  ): {
    order: OrderRecord;
    deliveryDir: string;
    files: string[];
  } {
    const data = this.db.getOrder(orderId);
    if (!data) throw new Error(`Order not found: ${orderId}`);

    const requiredDocs = getRequiredDocumentTypes(data.profile);
    const deliveryDir = path.join(data.order.workspaceDir, 'delivery');
    fs.mkdirSync(deliveryDir, { recursive: true });

    const files: string[] = [];
    const hadPreviousDelivery = data.documents.some((d) => d.isDelivered);

    for (const dt of requiredDocs) {
      const latest = this.db.getLatestDocument(orderId, dt);
      if (!latest || !latest.pdfPath || !latest.docxPath) {
        throw new Error(`Document ${dt} is not rendered yet for order ${orderId}.`);
      }
      if (!latest.qaPassed && !opts?.force) {
        throw new Error(
          `QA has not passed for ${dt} v${latest.version}. Run qa and fix critical issues before delivering.`
        );
      }

      const destPdf = path.join(deliveryDir, path.basename(latest.pdfPath));
      const destDocx = path.join(deliveryDir, path.basename(latest.docxPath));
      fs.copyFileSync(latest.pdfPath, destPdf);
      fs.copyFileSync(latest.docxPath, destDocx);
      this.db.markDocumentDelivered(latest.id);
      files.push(destPdf, destDocx);
    }

    const nextStatus: OrderStatus = hadPreviousDelivery ? 'redelivered' : 'delivered';
    this.db.updateOrderStatus(orderId, nextStatus);
    this.db.logEvent(orderId, 'deliver', { status: nextStatus, files });

    return {
      order: this.db.getOrder(orderId)!.order,
      deliveryDir,
      files,
    };
  }

  list(filter?: { status?: OrderStatus; deadlineBefore?: string; country?: CountryCode }) {
    return this.db.listOrders(filter);
  }

  show(orderId: string) {
    const data = this.db.getOrder(orderId);
    if (!data) throw new Error(`Order not found: ${orderId}`);
    return data;
  }

  exportClient(clientId: string) {
    const exp = this.db.exportClientData(clientId);
    if (!exp) throw new Error(`Client not found: ${clientId}`);
    return exp;
  }

  deleteClient(clientId: string) {
    return this.db.deleteClientCompletely(clientId);
  }
}
