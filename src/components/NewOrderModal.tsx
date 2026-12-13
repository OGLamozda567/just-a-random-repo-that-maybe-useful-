import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { ApplicationType, CountryCode } from '../core/schema';

interface NewOrderModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (orderId: string) => void;
}

export function NewOrderModal({ open, onClose, onCreated }: NewOrderModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [targetCountry, setTargetCountry] = useState<CountryCode>('japan');
  const [applicationType, setApplicationType] = useState<ApplicationType>('ssw_tokutei_ginou');
  const [targetRole, setTargetRole] = useState('');
  const [targetCompany, setTargetCompany] = useState('');
  const [deadline, setDeadline] = useState('');
  const [rawMessages, setRawMessages] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customerName.trim()) {
      setError('Customer name is required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/orders/intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          whatsappNumber: whatsappNumber.trim() || undefined,
          targetCountry,
          applicationType,
          targetRole: targetRole.trim() || undefined,
          targetCompany: targetCompany.trim() || undefined,
          deadline: deadline || undefined,
          rawMessages,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to register order.');
      }
      onCreated(data.order.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-order-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="new-order-title" className="text-base font-semibold text-slate-900">
            Register New Intake Order
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new order modal"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-sm text-red-800 rounded-md">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="intake-name" className="block text-xs font-medium text-slate-700 mb-1">
                Customer Name
              </label>
              <input
                id="intake-name"
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Budi Santoso"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="intake-wa" className="block text-xs font-medium text-slate-700 mb-1">
                WhatsApp Number
              </label>
              <input
                id="intake-wa"
                type="text"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="+6281234567890"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="intake-country" className="block text-xs font-medium text-slate-700 mb-1">
                Target Country Pack
              </label>
              <select
                id="intake-country"
                value={targetCountry}
                onChange={(e) => setTargetCountry(e.target.value as CountryCode)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="japan">Japan (Rirekisho + Shokumu)</option>
                <option value="korea">South Korea (Iryeokseo / Jagisogaeseo)</option>
                <option value="germany">Germany (Lebenslauf / Anschreiben)</option>
                <option value="english">English (ATS Resume)</option>
              </select>
            </div>

            <div>
              <label htmlFor="intake-app-type" className="block text-xs font-medium text-slate-700 mb-1">
                Application Type
              </label>
              <select
                id="intake-app-type"
                value={applicationType}
                onChange={(e) => setApplicationType(e.target.value as ApplicationType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="ssw_tokutei_ginou">SSW / Tokutei Ginou</option>
                <option value="ausbildung">Ausbildung / Vocational</option>
                <option value="internship">Internship / Trainee</option>
                <option value="entry_level">Entry Level</option>
                <option value="experienced">Experienced Professional</option>
                <option value="career_change">Career Change</option>
                <option value="study">Study Application</option>
                <option value="general">General</option>
              </select>
            </div>

            <div>
              <label htmlFor="intake-role" className="block text-xs font-medium text-slate-700 mb-1">
                Target Role
              </label>
              <input
                id="intake-role"
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g. Kaigo Caregiver / CNC Operator"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="intake-deadline" className="block text-xs font-medium text-slate-700 mb-1">
                Deadline (YYYY-MM-DD)
              </label>
              <input
                id="intake-deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="intake-company" className="block text-xs font-medium text-slate-700 mb-1">
              Target Company (Optional)
            </label>
            <input
              id="intake-company"
              type="text"
              value={targetCompany}
              onChange={(e) => setTargetCompany(e.target.value)}
              placeholder="e.g. Sakura Care Group"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="intake-messages" className="block text-xs font-medium text-slate-700 mb-1">
              Raw WhatsApp Intake Text (Indonesian / mixed notes)
            </label>
            <textarea
              id="intake-messages"
              rows={6}
              value={rawMessages}
              onChange={(e) => setRawMessages(e.target.value)}
              placeholder={`Nama: Budi Santoso\nTTL: Surabaya, 12 Mei 1999\nEmail: budi@example.com\nAlamat: Jl. Diponegoro 45, Surabaya 60241\nPendidikan: SMK Negeri 1 Surabaya Teknik Mesin (2014-2017)\nJLPT N4`}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50 transition-colors"
            >
              {submitting ? 'Registering...' : 'Create Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
