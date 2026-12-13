import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, FileText, RefreshCw, Send, Trash2, Download } from 'lucide-react';
import type {
  CanonicalProfile,
  DocumentRecord,
  OrderRecord,
  ProfileCheckResult,
  QAReport,
  RevisionRecord,
} from '../core/schema';

export interface OrderDetailPayload {
  order: OrderRecord;
  profile: CanonicalProfile;
  documents: DocumentRecord[];
  revisions: RevisionRecord[];
  check: ProfileCheckResult;
  indonesianReport: string;
  qaReports: Record<string, QAReport>;
}

interface OrderDetailViewProps {
  orderId: string;
  onRefreshQueue: () => void;
  onDeleted: () => void;
}

type DetailTab = 'profile' | 'qa_previews' | 'revisions';

export function OrderDetailView({ orderId, onRefreshQueue, onDeleted }: OrderDetailViewProps) {
  const [detail, setDetail] = useState<OrderDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('profile');
  const [revisionReason, setRevisionReason] = useState('');

  async function fetchDetail() {
    setLoading(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load order.');
      setDetail(data);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchDetail();
  }, [orderId]);

  async function runAction(label: string, url: string, body?: unknown) {
    setBusyAction(label);
    setActionError(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : '{}',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `${label} failed.`);
      await fetchDetail();
      onRefreshQueue();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteClient() {
    if (!detail) return;
    setBusyAction('Deleting client');
    try {
      const res = await fetch(`/api/clients/${encodeURIComponent(detail.order.clientId)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed.');
      onDeleted();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  }

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <p className="text-sm text-slate-500">Loading order details...</p>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <p className="text-sm text-red-700">{actionError || 'Order not found.'}</p>
      </div>
    );
  }

  const { order, profile, documents, revisions, check, indonesianReport, qaReports } = detail;
  const qaList = Object.values(qaReports);

  return (
    <div className="bg-white border border-slate-200 rounded-lg">
      {/* Order Summary Header */}
      <div className="p-5 sm:p-6 border-b border-slate-200 space-y-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 font-mono tabular-nums">
            <span className="whitespace-nowrap">{order.id}</span>
            <span aria-hidden="true">·</span>
            <span className="uppercase whitespace-nowrap">{order.targetCountry}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{order.applicationType}</span>
            {order.deadline && (
              <>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">Due {order.deadline}</span>
              </>
            )}
          </div>
          <h2 className="text-xl font-semibold text-slate-900">
            {order.customerName}
          </h2>
          <p className="text-sm text-slate-600">
            <span>{order.targetRole || 'General application'}</span>
            {order.targetCompany ? <span> at {order.targetCompany}</span> : null}
            <span className="mx-2 text-slate-300" aria-hidden="true">/</span>
            <span className="font-medium text-slate-800 whitespace-nowrap">Status: {order.status}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => runAction('Check', `/api/orders/${order.id}/check`)}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            Run Check
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => runAction('Draft Offline', `/api/orders/${order.id}/draft`, { noAi: true })}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            Draft (Offline)
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => runAction('Render', `/api/orders/${order.id}/render`)}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            Render PDF + DOCX
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => runAction('QA', `/api/orders/${order.id}/qa`)}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            Run QA
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => runAction('Deliver', `/api/orders/${order.id}/deliver`)}
            className="px-4 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap inline-flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            Deliver Package
          </button>
        </div>
      </div>

      {busyAction && (
        <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 flex items-center gap-2">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          <span>Running {busyAction}...</span>
        </div>
      )}

      {actionError && (
        <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 text-sm text-red-800 rounded-md">
          {actionError}
        </div>
      )}

      {/* Segmented View Tabs */}
      <div className="px-5 sm:px-6 pt-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-md">
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'profile'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Profile & Missing Info
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('qa_previews')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'qa_previews'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            QA Report & Previews ({documents.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('revisions')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'revisions'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Revisions & Privacy ({revisions.length})
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500 pb-2">
          <a
            href={`/api/clients/${encodeURIComponent(order.clientId)}/export`}
            target="_blank"
            rel="noreferrer"
            className="hover:text-slate-900 inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Client JSON
          </a>
          <button
            type="button"
            onClick={handleDeleteClient}
            className="text-red-700 hover:text-red-900 inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Client Data
          </button>
        </div>
      </div>

      {/* Tab Content */}
      <div className="p-6">
        {activeTab === 'profile' && (
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Indonesian Missing-Information Report
              </h3>
              <pre className="p-4 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                {indonesianReport}
              </pre>
            </div>

            {check.timelineIssues.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-2">
                  Timeline Audit Notes
                </h3>
                <ul className="space-y-1.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 p-4 rounded-md">
                  {check.timelineIssues.map((issue, idx) => (
                    <li key={idx}>
                      <span className="font-mono uppercase">{issue.severity}</span> · {issue.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-slate-200">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-2">Identity & Contact</h3>
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
                    <dt className="text-slate-500">Full Name</dt>
                    <dd className="text-slate-900 font-medium">{profile.identity.fullName}</dd>
                  </div>
                  {profile.identity.furigana && (
                    <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
                      <dt className="text-slate-500">Furigana</dt>
                      <dd className="text-slate-900">{profile.identity.furigana}</dd>
                    </div>
                  )}
                  {profile.identity.hangulName && (
                    <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
                      <dt className="text-slate-500">Hangul</dt>
                      <dd className="text-slate-900">{profile.identity.hangulName}</dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
                    <dt className="text-slate-500">DOB / Age</dt>
                    <dd className="text-slate-900 font-mono tabular-nums">
                      {profile.identity.dateOfBirth || '-'}
                      {check.calculatedAge !== undefined ? ` (${check.calculatedAge} yrs)` : ''}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
                    <dt className="text-slate-500">Email</dt>
                    <dd className="text-slate-900">{profile.contact.email || '-'}</dd>
                  </div>
                  <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
                    <dt className="text-slate-500">Phone</dt>
                    <dd className="text-slate-900 font-mono tabular-nums">{profile.contact.phone || '-'}</dd>
                  </div>
                  <div className="flex justify-between gap-2 py-1 border-b border-slate-100">
                    <dt className="text-slate-500">Address</dt>
                    <dd className="text-slate-900 text-right">{profile.contact.address || profile.contact.city || '-'}</dd>
                  </div>
                </dl>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-2">Education, Work & Languages</h3>
                <div className="space-y-3 text-xs">
                  <div>
                    <div className="text-slate-500 font-medium mb-1">Education ({profile.education.length})</div>
                    {profile.education.map((e) => (
                      <div key={e.id} className="py-1 border-b border-slate-100">
                        <span className="font-medium text-slate-900">{e.institution}</span>
                        <span className="text-slate-500"> · {e.startDate || '?'} – {e.endDate || '?'}</span>
                      </div>
                    ))}
                  </div>
                  <div>
                    <div className="text-slate-500 font-medium mb-1">Work Experience ({profile.work.length})</div>
                    {profile.work.map((w) => (
                      <div key={w.id} className="py-1 border-b border-slate-100">
                        <span className="font-medium text-slate-900">{w.role}</span> at {w.company}
                        <span className="text-slate-500"> · {w.startDate || '?'} – {w.endDate || '?'}</span>
                      </div>
                    ))}
                  </div>
                  <div>
                    <div className="text-slate-500 font-medium mb-1">Languages ({profile.languages.length})</div>
                    <div className="text-slate-800">
                      {profile.languages.map((l) => `${l.language} (${l.level})`).join(' · ') || 'None specified'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'qa_previews' && (
          <div className="space-y-6">
            {documents.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-slate-300 rounded-md">
                <p className="text-sm text-slate-600 mb-3">
                  No document versions drafted yet for this order.
                </p>
                <button
                  type="button"
                  onClick={() => runAction('Draft Offline', `/api/orders/${order.id}/draft`, { noAi: true })}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                >
                  Generate Initial Draft
                </button>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Document</th>
                        <th className="px-4 py-2.5 font-medium">Ver</th>
                        <th className="px-4 py-2.5 font-medium">Prompt / Mode</th>
                        <th className="px-4 py-2.5 font-medium">QA</th>
                        <th className="px-4 py-2.5 font-medium">Outputs</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {documents.map((doc) => {
                        const pdfName = doc.pdfPath ? doc.pdfPath.split('/').pop() : null;
                        const docxName = doc.docxPath ? doc.docxPath.split('/').pop() : null;
                        return (
                          <tr key={doc.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3 font-medium text-slate-900">
                              {doc.documentType}
                              {doc.isDelivered ? ' (Delivered)' : ''}
                            </td>
                            <td className="px-4 py-3 font-mono tabular-nums">v{doc.version}</td>
                            <td className="px-4 py-3 font-mono text-slate-600">
                              {doc.promptVersion} · {doc.aiMode}
                            </td>
                            <td className="px-4 py-3">
                              {doc.qaPassed === true && (
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                  <CheckCircle2 className="w-3.5 h-3.5" /> PASS
                                </span>
                              )}
                              {doc.qaPassed === false && (
                                <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                                  <AlertTriangle className="w-3.5 h-3.5" /> FAIL
                                </span>
                              )}
                              {doc.qaPassed === undefined && (
                                <span className="text-slate-500">Pending</span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                {pdfName ? (
                                  <a
                                    href={`/api/orders/${order.id}/files/rendered/${encodeURIComponent(pdfName)}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-blue-700 hover:underline inline-flex items-center gap-1 font-medium"
                                  >
                                    <FileText className="w-3.5 h-3.5" /> PDF
                                  </a>
                                ) : (
                                  <span className="text-slate-400">No PDF</span>
                                )}
                                {docxName && (
                                  <a
                                    href={`/api/orders/${order.id}/files/rendered/${encodeURIComponent(docxName)}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-blue-700 hover:underline inline-flex items-center gap-1 font-medium"
                                  >
                                    <Download className="w-3.5 h-3.5" /> DOCX
                                  </a>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {qaList.map((rep) => (
                  <div key={`${rep.documentType}_${rep.version}`} className="border border-slate-200 rounded-md p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                      <div className="text-sm font-semibold text-slate-900">
                        QA Audit: {rep.documentType} v{rep.version}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-slate-600">
                        Result: {rep.passed ? 'PASS' : 'FAIL'} · Pages: {rep.pageCount} ({rep.actualPageSize}) · Fonts: {rep.embeddedFonts.length}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                      {rep.checks.map((c) => {
                        let summary = c.details;
                        if (c.name === 'fonts_embedded' && rep.embeddedFonts.length > 0) {
                          const uniqueFamilies = Array.from(
                            new Set(rep.embeddedFonts.map((f) => f.replace(/^[A-Z]{6}\+/, ''))),
                          );
                          summary = `${uniqueFamilies.slice(0, 4).join(', ')}${uniqueFamilies.length > 4 ? ` (+${uniqueFamilies.length - 4} more)` : ''} — ${rep.embeddedFonts.length} font subsets embedded.`;
                        }
                        return (
                          <div key={c.name} className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                            <div className="flex items-center justify-between gap-2 font-medium">
                              <span className="font-mono text-slate-800">{c.name}</span>
                              <span className={c.passed ? 'text-emerald-700' : c.severity === 'critical' ? 'text-red-700' : 'text-amber-700'}>
                                {c.passed ? 'OK' : c.severity.toUpperCase()}
                              </span>
                            </div>
                            <p className="text-slate-600 mt-1 line-clamp-2" title={c.details}>
                              {summary}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    {rep.thumbnailPaths.length > 0 && (
                      <div>
                        <div className="text-xs font-medium text-slate-700 mb-2">
                          Rendered Page Thumbnails ({rep.thumbnailPaths.length})
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          {rep.thumbnailPaths.map((tp) => {
                            const fname = tp.split('/').pop()!;
                            return (
                              <div key={fname} className="border border-slate-200 rounded bg-slate-50 p-2">
                                <img
                                  src={`/api/orders/${order.id}/files/previews/${encodeURIComponent(fname)}`}
                                  alt={`${rep.documentType} preview ${fname}`}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-auto border border-slate-200 bg-white"
                                />
                                <div className="text-[11px] font-mono text-slate-500 mt-1 truncate">
                                  {fname}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {activeTab === 'revisions' && (
          <div className="space-y-6">
            <div className="border border-slate-200 rounded-md p-4">
              <h3 className="text-sm font-semibold text-slate-900 mb-2">Create Revision (New Version)</h3>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={revisionReason}
                  onChange={(e) => setRevisionReason(e.target.value)}
                  placeholder="Describe what changed (e.g. Customer confirmed JLPT N3 date)"
                  className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  disabled={!revisionReason.trim() || Boolean(busyAction)}
                  onClick={async () => {
                    await runAction('Revise', `/api/orders/${order.id}/revise`, {
                      reason: revisionReason.trim(),
                      requestedBy: 'customer',
                      noAi: true,
                    });
                    setRevisionReason('');
                  }}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
                >
                  Record & Build Next Version
                </button>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">Version & Revision History</h3>
              {revisions.length === 0 ? (
                <p className="text-xs text-slate-500">No revision records yet.</p>
              ) : (
                <div className="border border-slate-200 rounded-md divide-y divide-slate-200 text-xs">
                  {revisions.map((r) => (
                    <div key={r.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-medium text-slate-900">
                          {r.documentType} v{r.fromVersion ?? 0} → v{r.toVersion}
                        </span>
                        <span className="text-slate-500"> · {r.requestedBy} · {r.reason}</span>
                        <div className="text-slate-600 mt-0.5">{r.diffSummary}</div>
                      </div>
                      <div className="font-mono tabular-nums text-slate-500 shrink-0">
                        {r.createdAt.slice(0, 19).replace('T', ' ')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
