import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  CanonicalProfile,
  ClientRecord,
  CountryCode,
  DocumentRecord,
  DocumentType,
  OrderRecord,
  OrderStatus,
  RevisionRecord,
} from './schema.js';

export class CVDatabase {
  private db: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath = process.env.CVTOOL_DB_PATH || path.resolve('data/cvtool.sqlite')) {
    this.dbPath = dbPath;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS clients (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        whatsapp_number TEXT,
        email TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
        customer_name TEXT NOT NULL,
        target_country TEXT NOT NULL,
        application_type TEXT NOT NULL,
        target_role TEXT,
        target_company TEXT,
        deadline TEXT,
        status TEXT NOT NULL,
        package_notes TEXT,
        workspace_dir TEXT NOT NULL,
        canonical_profile_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS raw_intakes (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        metadata_json TEXT NOT NULL,
        raw_messages TEXT NOT NULL,
        attachments_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        document_type TEXT NOT NULL,
        version INTEGER NOT NULL,
        prompt_version TEXT NOT NULL,
        ai_mode TEXT NOT NULL,
        draft_json_path TEXT NOT NULL,
        html_path TEXT,
        pdf_path TEXT,
        docx_path TEXT,
        qa_report_path TEXT,
        qa_passed INTEGER,
        is_delivered INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE(order_id, document_type, version)
      );

      CREATE TABLE IF NOT EXISTS revisions (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        document_type TEXT NOT NULL,
        from_version INTEGER,
        to_version INTEGER NOT NULL,
        requested_by TEXT NOT NULL,
        reason TEXT NOT NULL,
        diff_summary TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_events (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL,
        details_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
  }

  close() {
    this.db.close();
  }

  upsertClient(client: {
    id: string;
    fullName: string;
    whatsappNumber?: string;
    email?: string;
  }): ClientRecord {
    const now = new Date().toISOString();
    const existing = this.db
      .prepare('SELECT * FROM clients WHERE id = ?')
      .get(client.id) as Record<string, string> | undefined;

    if (existing) {
      this.db
        .prepare(
          `UPDATE clients SET full_name = ?, whatsapp_number = COALESCE(?, whatsapp_number), email = COALESCE(?, email), updated_at = ? WHERE id = ?`
        )
        .run(
          client.fullName,
          client.whatsappNumber ?? null,
          client.email ?? null,
          now,
          client.id
        );
    } else {
      this.db
        .prepare(
          `INSERT INTO clients (id, full_name, whatsapp_number, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          client.id,
          client.fullName,
          client.whatsappNumber ?? null,
          client.email ?? null,
          now,
          now
        );
    }

    return this.getClient(client.id)!;
  }

  getClient(clientId: string): ClientRecord | null {
    const row = this.db
      .prepare('SELECT * FROM clients WHERE id = ?')
      .get(clientId) as Record<string, string> | undefined;
    if (!row) return null;
    return {
      id: row.id,
      fullName: row.full_name,
      whatsappNumber: row.whatsapp_number || undefined,
      email: row.email || undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  createOrUpdateOrder(input: {
    id: string;
    clientId: string;
    customerName: string;
    targetCountry: CountryCode;
    applicationType: string;
    targetRole?: string;
    targetCompany?: string;
    deadline?: string;
    status: OrderStatus;
    packageNotes?: string;
    workspaceDir: string;
    profile: CanonicalProfile;
  }): OrderRecord {
    const now = new Date().toISOString();
    const existing = this.db
      .prepare('SELECT id FROM orders WHERE id = ?')
      .get(input.id);

    if (existing) {
      this.db
        .prepare(
          `UPDATE orders SET customer_name = ?, target_country = ?, application_type = ?, target_role = ?, target_company = ?, deadline = ?, status = ?, package_notes = ?, workspace_dir = ?, canonical_profile_json = ?, updated_at = ? WHERE id = ?`
        )
        .run(
          input.customerName,
          input.targetCountry,
          input.applicationType,
          input.targetRole ?? null,
          input.targetCompany ?? null,
          input.deadline ?? null,
          input.status,
          input.packageNotes ?? null,
          input.workspaceDir,
          JSON.stringify(input.profile),
          now,
          input.id
        );
    } else {
      this.db
        .prepare(
          `INSERT INTO orders (id, client_id, customer_name, target_country, application_type, target_role, target_company, deadline, status, package_notes, workspace_dir, canonical_profile_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.id,
          input.clientId,
          input.customerName,
          input.targetCountry,
          input.applicationType,
          input.targetRole ?? null,
          input.targetCompany ?? null,
          input.deadline ?? null,
          input.status,
          input.packageNotes ?? null,
          input.workspaceDir,
          JSON.stringify(input.profile),
          now,
          now
        );
    }

    return this.getOrder(input.id)!.order;
  }

  saveRawIntake(input: {
    id: string;
    orderId: string;
    metadata: unknown;
    rawMessages: string;
    attachments: unknown;
  }) {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO raw_intakes (id, order_id, metadata_json, raw_messages, attachments_json, created_at) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.id,
        input.orderId,
        JSON.stringify(input.metadata),
        input.rawMessages,
        JSON.stringify(input.attachments),
        now
      );
  }

  updateOrderStatus(orderId: string, status: OrderStatus) {
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?')
      .run(status, now, orderId);
  }

  updateOrderProfile(orderId: string, profile: CanonicalProfile) {
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE orders SET canonical_profile_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(profile), now, orderId);
  }

  getOrder(orderId: string): {
    order: OrderRecord;
    profile: CanonicalProfile;
    documents: DocumentRecord[];
    revisions: RevisionRecord[];
  } | null {
    const row = this.db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(orderId) as Record<string, string> | undefined;
    if (!row) return null;

    const docs = this.db
      .prepare('SELECT * FROM documents WHERE order_id = ? ORDER BY document_type ASC, version DESC')
      .all(orderId) as Array<Record<string, unknown>>;

    const revs = this.db
      .prepare('SELECT * FROM revisions WHERE order_id = ? ORDER BY created_at DESC')
      .all(orderId) as Array<Record<string, unknown>>;

    return {
      order: {
        id: row.id,
        clientId: row.client_id,
        customerName: row.customer_name,
        targetCountry: row.target_country as CountryCode,
        applicationType: row.application_type as OrderRecord['applicationType'],
        targetRole: row.target_role || undefined,
        targetCompany: row.target_company || undefined,
        deadline: row.deadline || undefined,
        status: row.status as OrderStatus,
        packageNotes: row.package_notes || undefined,
        workspaceDir: row.workspace_dir,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
      profile: JSON.parse(row.canonical_profile_json) as CanonicalProfile,
      documents: docs.map((d) => ({
        id: String(d.id),
        orderId: String(d.order_id),
        documentType: d.document_type as DocumentType,
        version: Number(d.version),
        promptVersion: String(d.prompt_version),
        aiMode: String(d.ai_mode),
        draftJsonPath: String(d.draft_json_path),
        htmlPath: d.html_path ? String(d.html_path) : undefined,
        pdfPath: d.pdf_path ? String(d.pdf_path) : undefined,
        docxPath: d.docx_path ? String(d.docx_path) : undefined,
        qaReportPath: d.qa_report_path ? String(d.qa_report_path) : undefined,
        qaPassed: d.qa_passed === null || d.qa_passed === undefined ? undefined : Boolean(d.qa_passed),
        isDelivered: Boolean(d.is_delivered),
        createdAt: String(d.created_at),
      })),
      revisions: revs.map((r) => ({
        id: String(r.id),
        orderId: String(r.order_id),
        documentType: r.document_type as DocumentType,
        fromVersion: r.from_version === null ? null : Number(r.from_version),
        toVersion: Number(r.to_version),
        requestedBy: r.requested_by as RevisionRecord['requestedBy'],
        reason: String(r.reason),
        diffSummary: String(r.diff_summary),
        createdAt: String(r.created_at),
      })),
    };
  }

  listOrders(filter?: { status?: OrderStatus; deadlineBefore?: string; country?: CountryCode }): OrderRecord[] {
    const clauses: string[] = [];
    const params: string[] = [];

    if (filter?.status) {
      clauses.push('status = ?');
      params.push(filter.status);
    }
    if (filter?.deadlineBefore) {
      clauses.push('deadline IS NOT NULL AND deadline <= ?');
      params.push(filter.deadlineBefore);
    }
    if (filter?.country) {
      clauses.push('target_country = ?');
      params.push(filter.country);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(`SELECT * FROM orders ${where} ORDER BY CASE WHEN deadline IS NULL THEN 1 ELSE 0 END, deadline ASC, updated_at DESC`)
      .all(...params) as Array<Record<string, string>>;

    return rows.map((row) => ({
      id: row.id,
      clientId: row.client_id,
      customerName: row.customer_name,
      targetCountry: row.target_country as CountryCode,
      applicationType: row.application_type as OrderRecord['applicationType'],
      targetRole: row.target_role || undefined,
      targetCompany: row.target_company || undefined,
      deadline: row.deadline || undefined,
      status: row.status as OrderStatus,
      packageNotes: row.package_notes || undefined,
      workspaceDir: row.workspace_dir,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  getNextDocumentVersion(orderId: string, documentType: DocumentType): number {
    const row = this.db
      .prepare('SELECT MAX(version) as max_v FROM documents WHERE order_id = ? AND document_type = ?')
      .get(orderId, documentType) as { max_v: number | null } | undefined;
    return (row?.max_v ?? 0) + 1;
  }

  getLatestDocument(orderId: string, documentType: DocumentType): DocumentRecord | null {
    const row = this.db
      .prepare('SELECT * FROM documents WHERE order_id = ? AND document_type = ? ORDER BY version DESC LIMIT 1')
      .get(orderId, documentType) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      orderId: String(row.order_id),
      documentType: row.document_type as DocumentType,
      version: Number(row.version),
      promptVersion: String(row.prompt_version),
      aiMode: String(row.ai_mode),
      draftJsonPath: String(row.draft_json_path),
      htmlPath: row.html_path ? String(row.html_path) : undefined,
      pdfPath: row.pdf_path ? String(row.pdf_path) : undefined,
      docxPath: row.docx_path ? String(row.docx_path) : undefined,
      qaReportPath: row.qa_report_path ? String(row.qa_report_path) : undefined,
      qaPassed: row.qa_passed === null || row.qa_passed === undefined ? undefined : Boolean(row.qa_passed),
      isDelivered: Boolean(row.is_delivered),
      createdAt: String(row.created_at),
    };
  }

  getDocumentVersion(orderId: string, documentType: DocumentType, version: number): DocumentRecord | null {
    const row = this.db
      .prepare('SELECT * FROM documents WHERE order_id = ? AND document_type = ? AND version = ?')
      .get(orderId, documentType, version) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      orderId: String(row.order_id),
      documentType: row.document_type as DocumentType,
      version: Number(row.version),
      promptVersion: String(row.prompt_version),
      aiMode: String(row.ai_mode),
      draftJsonPath: String(row.draft_json_path),
      htmlPath: row.html_path ? String(row.html_path) : undefined,
      pdfPath: row.pdf_path ? String(row.pdf_path) : undefined,
      docxPath: row.docx_path ? String(row.docx_path) : undefined,
      qaReportPath: row.qa_report_path ? String(row.qa_report_path) : undefined,
      qaPassed: row.qa_passed === null || row.qa_passed === undefined ? undefined : Boolean(row.qa_passed),
      isDelivered: Boolean(row.is_delivered),
      createdAt: String(row.created_at),
    };
  }

  createDocumentRecord(doc: {
    id: string;
    orderId: string;
    documentType: DocumentType;
    version: number;
    promptVersion: string;
    aiMode: string;
    draftJsonPath: string;
  }): DocumentRecord {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO documents (id, order_id, document_type, version, prompt_version, ai_mode, draft_json_path, is_delivered, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        doc.id,
        doc.orderId,
        doc.documentType,
        doc.version,
        doc.promptVersion,
        doc.aiMode,
        doc.draftJsonPath,
        now
      );
    return this.getDocumentVersion(doc.orderId, doc.documentType, doc.version)!;
  }

  updateDocumentRenderedPaths(
    docId: string,
    paths: { htmlPath: string; pdfPath: string; docxPath: string }
  ) {
    this.db
      .prepare('UPDATE documents SET html_path = ?, pdf_path = ?, docx_path = ? WHERE id = ?')
      .run(paths.htmlPath, paths.pdfPath, paths.docxPath, docId);
  }

  updateDocumentQA(docId: string, qaReportPath: string, passed: boolean) {
    this.db
      .prepare('UPDATE documents SET qa_report_path = ?, qa_passed = ? WHERE id = ?')
      .run(qaReportPath, passed ? 1 : 0, docId);
  }

  markDocumentDelivered(docId: string) {
    this.db
      .prepare('UPDATE documents SET is_delivered = 1 WHERE id = ?')
      .run(docId);
  }

  addRevision(rev: {
    id: string;
    orderId: string;
    documentType: DocumentType;
    fromVersion: number | null;
    toVersion: number;
    requestedBy: 'operator' | 'customer' | 'system';
    reason: string;
    diffSummary: string;
  }) {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO revisions (id, order_id, document_type, from_version, to_version, requested_by, reason, diff_summary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        rev.id,
        rev.orderId,
        rev.documentType,
        rev.fromVersion,
        rev.toVersion,
        rev.requestedBy,
        rev.reason,
        rev.diffSummary,
        now
      );
  }

  logEvent(orderId: string, eventType: string, details: unknown) {
    const now = new Date().toISOString();
    const id = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this.db
      .prepare(
        `INSERT INTO audit_events (id, order_id, event_type, details_json, created_at) VALUES (?, ?, ?, ?, ?)`
      )
      .run(id, orderId, eventType, JSON.stringify(details), now);
  }

  exportClientData(clientId: string): {
    client: ClientRecord;
    orders: Array<{
      order: OrderRecord;
      profile: CanonicalProfile;
      documents: DocumentRecord[];
      revisions: RevisionRecord[];
      rawIntakes: unknown[];
    }>;
  } | null {
    const client = this.getClient(clientId);
    if (!client) return null;

    const orderRows = this.db
      .prepare('SELECT id FROM orders WHERE client_id = ?')
      .all(clientId) as Array<{ id: string }>;

    const orders = orderRows.map((o) => {
      const full = this.getOrder(o.id)!;
      const intakes = this.db
        .prepare('SELECT * FROM raw_intakes WHERE order_id = ?')
        .all(o.id) as Array<Record<string, string>>;
      return {
        ...full,
        rawIntakes: intakes.map((ri) => ({
          id: ri.id,
          metadata: JSON.parse(ri.metadata_json),
          rawMessages: ri.raw_messages,
          attachments: JSON.parse(ri.attachments_json),
          createdAt: ri.created_at,
        })),
      };
    });

    return { client, orders };
  }

  /**
   * Complete privacy deletion: removes DB rows (cascades orders, raw_intakes, documents, revisions, audit_events)
   * AND deletes all order workspace directories from disk.
   */
  deleteClientCompletely(clientId: string): { deletedOrders: number; deletedDirs: string[] } {
    const orderRows = this.db
      .prepare('SELECT workspace_dir FROM orders WHERE client_id = ?')
      .all(clientId) as Array<{ workspace_dir: string }>;

    const deletedDirs: string[] = [];
    for (const row of orderRows) {
      if (row.workspace_dir && fs.existsSync(row.workspace_dir)) {
        fs.rmSync(row.workspace_dir, { recursive: true, force: true });
        deletedDirs.push(row.workspace_dir);
      }
    }

    this.db.prepare('DELETE FROM clients WHERE id = ?').run(clientId);
    return {
      deletedOrders: orderRows.length,
      deletedDirs,
    };
  }
}
