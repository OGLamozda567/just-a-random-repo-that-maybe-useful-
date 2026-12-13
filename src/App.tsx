import React, { useEffect, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import type { CountryCode, OrderRecord, OrderStatus } from './core/schema';
import { NewOrderModal } from './components/NewOrderModal';
import { OrderDetailView } from './components/OrderDetailView';

type NavView = 'orders' | 'standards' | 'cli';

const STATUS_FILTERS: Array<{ label: string; value: 'all' | OrderStatus }> = [
  { label: 'All Orders', value: 'all' },
  { label: 'Awaiting Info', value: 'awaiting_info' },
  { label: 'Drafting', value: 'drafting' },
  { label: 'Operator Review', value: 'operator_review' },
  { label: 'Delivered', value: 'delivered' },
  { label: 'Redelivered', value: 'redelivered' },
];

export default function App() {
  const [navView, setNavView] = useState<NavView>('orders');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [countryFilter, setCountryFilter] = useState<'all' | CountryCode>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadOrders(keepSelected?: string | null) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (countryFilter !== 'all') params.set('country', countryFilter);
      const res = await fetch(`/api/orders?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load orders.');
      const list = (data.orders || []) as OrderRecord[];
      setOrders(list);
      if (keepSelected !== undefined) {
        setSelectedOrderId(keepSelected);
      } else if (list.length > 0 && (!selectedOrderId || !list.some((o) => o.id === selectedOrderId))) {
        setSelectedOrderId(list[0].id);
      } else if (list.length === 0) {
        setSelectedOrderId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOrders();
  }, [statusFilter, countryFilter]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Three-Zone Top Bar */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3 sm:gap-8">
          <a
            href="#orders"
            onClick={(e) => {
              e.preventDefault();
              setNavView('orders');
            }}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            CV Production Workbench
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setNavView('orders')}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                navView === 'orders'
                  ? 'text-slate-900 border-b-2 border-blue-700'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Orders Queue
            </button>
            <button
              type="button"
              onClick={() => setNavView('standards')}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                navView === 'standards'
                  ? 'text-slate-900 border-b-2 border-blue-700'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Country Standards
            </button>
            <button
              type="button"
              onClick={() => setNavView('cli')}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                navView === 'cli'
                  ? 'text-slate-900 border-b-2 border-blue-700'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              CLI Reference
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setNewOrderOpen(true)}
              className="px-3 sm:px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              New Order
            </button>
          </div>
        </div>
        <nav className="flex md:hidden border-t border-slate-100 px-4 py-2 gap-5 text-xs font-medium overflow-x-auto">
          <button
            type="button"
            onClick={() => setNavView('orders')}
            className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
              navView === 'orders'
                ? 'text-slate-900 border-b-2 border-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Orders Queue
          </button>
          <button
            type="button"
            onClick={() => setNavView('standards')}
            className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
              navView === 'standards'
                ? 'text-slate-900 border-b-2 border-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Country Standards
          </button>
          <button
            type="button"
            onClick={() => setNavView('cli')}
            className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
              navView === 'cli'
                ? 'text-slate-900 border-b-2 border-blue-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            CLI Reference
          </button>
        </nav>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {navView === 'orders' && (
          <div className="space-y-5">
            {/* Filter Toolbar */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-md">
                {STATUS_FILTERS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setStatusFilter(f.value)}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      statusFilter === f.value
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3">
                <label htmlFor="country-filter" className="sr-only">
                  Filter by country
                </label>
                <select
                  id="country-filter"
                  value={countryFilter}
                  onChange={(e) => setCountryFilter(e.target.value as 'all' | CountryCode)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-700"
                >
                  <option value="all">All Countries</option>
                  <option value="japan">Japan</option>
                  <option value="korea">South Korea</option>
                  <option value="germany">Germany</option>
                  <option value="english">English</option>
                </select>

                <button
                  type="button"
                  onClick={() => loadOrders()}
                  aria-label="Refresh orders list"
                  className="p-2 text-slate-600 bg-white border border-slate-300 rounded-md hover:text-slate-900"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-sm text-red-800 rounded-md">
                {error}
              </div>
            )}

            {/* Split Workspace: Orders Queue + Detail Inspection */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <h1 className="text-sm font-semibold text-slate-900">
                    Orders Queue
                  </h1>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {orders.length} total
                  </span>
                </div>

                {loading ? (
                  <div className="p-6 text-xs text-slate-500">Loading orders...</div>
                ) : orders.length === 0 ? (
                  <div className="p-6 text-center space-y-3">
                    <p className="text-sm text-slate-600">No orders match the current filter.</p>
                    <button
                      type="button"
                      onClick={() => setNewOrderOpen(true)}
                      className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                    >
                      Register First Order
                    </button>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-200">
                    {orders.map((order) => {
                      const active = selectedOrderId === order.id;
                      return (
                        <li key={order.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedOrderId(order.id)}
                            className={`w-full text-left px-4 py-3.5 transition-colors ${
                              active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-900 truncate">
                                {order.customerName}
                              </span>
                              <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                                {order.deadline || 'No deadline'}
                              </span>
                            </div>
                            <div className="text-xs text-slate-600 mt-1 truncate">
                              {order.targetRole || order.applicationType}
                              {order.targetCompany ? ` · ${order.targetCompany}` : ''}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 mt-1.5 flex items-center gap-1.5">
                              <span>{order.id}</span>
                              <span aria-hidden="true">·</span>
                              <span className="uppercase">{order.targetCountry}</span>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-700 font-medium">{order.status}</span>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="lg:col-span-8">
                {selectedOrderId ? (
                  <OrderDetailView
                    orderId={selectedOrderId}
                    onRefreshQueue={() => loadOrders(selectedOrderId)}
                    onDeleted={() => loadOrders()}
                  />
                ) : (
                  <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
                    Select an order from the queue or create a new intake order to inspect documents and QA results.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {navView === 'standards' && (
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
            <div>
              <h1 className="text-lg font-semibold text-slate-900">Country CV Standards Implemented</h1>
              <p className="text-sm text-slate-600 mt-1">
                Every pack produces print-ready PDF and DOCX pairs with embedded fonts and automated QA verification. Full source URLs are documented in <code className="font-mono">docs/standards.md</code>.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
              <div className="p-4 border border-slate-200 rounded-md space-y-2">
                <h2 className="font-semibold text-slate-900">Japan — 履歴書 & 職務経歴書</h2>
                <p className="text-slate-600 text-xs leading-relaxed">
                  Follows MHLW 2021 model: optional gender blank by default, no spouse/dependents/commute fields, oldest-first education & work history on separate lines, 30×40 mm photo frame, auto-calculated age as of submission date, plus free-format Shokumu Keirekisho.
                </p>
              </div>
              <div className="p-4 border border-slate-200 rounded-md space-y-2">
                <h2 className="font-semibold text-slate-900">South Korea — 이력서 & 자기소개서</h2>
                <p className="text-slate-600 text-xs leading-relaxed">
                  Structured table layout with Hangul + original name, reverse-chronological education before work, TOPIK scores, configurable blind-hiring mode, zero RRN/religion/marital/height fields, and optional Jagisogaeseo with live Korean character counters.
                </p>
              </div>
              <div className="p-4 border border-slate-200 rounded-md space-y-2">
                <h2 className="font-semibold text-slate-900">Germany — Lebenslauf & Anschreiben</h2>
                <p className="text-slate-600 text-xs leading-relaxed">
                  Tabellarischer Lebenslauf (A4, max 2 pages, MM/YYYY dates left, details right), CEFR A1–C2 languages, photo/DOB/birthplace/nationality off by default, unexplained timeline gap alerts, and optional DIN 5008 1-page Anschreiben.
                </p>
              </div>
              <div className="p-4 border border-slate-200 rounded-md space-y-2">
                <h2 className="font-semibold text-slate-900">English — ATS Resume</h2>
                <p className="text-slate-600 text-xs leading-relaxed">
                  Single-column ATS-safe flow with US Letter / A4 toggle, body-only contact details, no tables/icons/photos/DOB/nationality, 10.5 pt Noto Sans, action-verb + measurable result bullets, and extractable PDF text layer verification.
                </p>
              </div>
            </div>
          </div>
        )}

        {navView === 'cli' && (
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <h1 className="text-lg font-semibold text-slate-900">Muse CLI Command Reference</h1>
            <p className="text-sm text-slate-600">
              All workflow stages run non-interactively via <code className="font-mono">npm run cli -- &lt;command&gt; --json</code> without requiring the web UI.
            </p>
            <pre className="p-4 bg-slate-900 text-slate-100 rounded-md text-xs font-mono overflow-x-auto leading-relaxed">
{`npm run cli -- intake samples/japan_rirekisho_intake --json
npm run cli -- check ORD-JP-001 --json
npm run cli -- draft ORD-JP-001 --no-ai --json
npm run cli -- render ORD-JP-001 --json
npm run cli -- qa ORD-JP-001 --json
npm run cli -- revise ORD-JP-001 --reason "Updated JLPT N3 date" --no-ai --json
npm run cli -- deliver ORD-JP-001 --json
npm run cli -- list --status operator_review --json
npm run cli -- show ORD-JP-001 --json
npm run cli -- export-client CLI-andi_pratama --out export.json
npm run cli -- delete-client CLI-andi_pratama --confirm`}
            </pre>
          </div>
        )}
      </main>

      <NewOrderModal
        open={newOrderOpen}
        onClose={() => setNewOrderOpen(false)}
        onCreated={(id) => loadOrders(id)}
      />
    </div>
  );
}
