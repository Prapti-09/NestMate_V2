'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { formatInr } from '@nestmate/shared';
import { Trash2 } from 'lucide-react';
import { API_BASE_URL, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface TenancySummary {
  id: string;
  status: string;
  property: { title: string };
  room: { name: string };
}

interface LedgerResponse {
  paymentDisclaimer: string;
  rentDues: Array<{
    id: string;
    periodMonth: string;
    dueDate: string;
    originalAmountInr: string;
    adjustedAmountInr: string;
    paidAmountInr: string;
    status: string;
    adjustmentReason: string | null;
    payments: Array<{
      id: string;
      amountInr: string;
      paymentDate: string;
      methodLabel: string;
      referenceNumber: string | null;
      status: string;
      evidences: Array<{ id: string; originalName: string }>;
    }>;
  }>;
  securityDeposit: {
    expectedInr: string;
    receivedInr: string;
    heldInr: string;
    adjustedInr: string;
    refundedInr: string;
    status: string;
    transactions: Array<{
      id: string;
      type: string;
      amountInr: string;
      transactionDate: string;
      reason: string;
    }>;
  } | null;
  sharedBills: Array<{
    id: string;
    allocatedAmountInr: string;
    allocationBasis: string;
    utilityBill: {
      title: string;
      category: string;
      billingMonth: string;
      totalAmountInr: string;
      dueDate: string;
    };
  }>;
}

interface PrivateExpense {
  id: string;
  title: string;
  category: string;
  amountInr: string;
  expenseDate: string;
  note: string | null;
}

export default function StudentLedgerPage() {
  const { user, loading: authLoading } = useAuth();
  const [tenancies, setTenancies] = useState<TenancySummary[]>([]);
  const [selectedTenancyId, setSelectedTenancyId] = useState('');
  const [ledger, setLedger] = useState<LedgerResponse | null>(null);
  const [expenses, setExpenses] = useState<PrivateExpense[]>([]);
  const [expenseTotal, setExpenseTotal] = useState(0);

  const [evDueId, setEvDueId] = useState('');
  const [evAmount, setEvAmount] = useState('');
  const [evDate, setEvDate] = useState(new Date().toISOString().slice(0, 10));
  const [evMethod, setEvMethod] = useState('UPI');
  const [evRef, setEvRef] = useState('');
  const [evFile, setEvFile] = useState<File | null>(null);

  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState('Groceries');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(new Date().toISOString().slice(0, 10));

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadExpenses = useCallback(async () => {
    const res = await apiFetch<{
      items: PrivateExpense[];
      summary: { totalInr: number };
    }>('/students/me/expenses');
    setExpenses(res.items);
    setExpenseTotal(res.summary.totalInr);
  }, []);

  const loadLedger = useCallback(async (tid: string) => {
    const res = await apiFetch<LedgerResponse>(`/tenancies/${tid}/ledger`);
    setLedger(res);
  }, []);

  useEffect(() => {
    if (authLoading || !user) return;
    apiFetch<TenancySummary[]>('/students/me/tenancies')
      .then((rows) => {
        setTenancies(rows);
        if (rows[0]) {
          setSelectedTenancyId(rows[0].id);
          loadLedger(rows[0].id);
        }
      })
      .catch(() => {});
    loadExpenses().catch(() => {});
  }, [authLoading, user, loadExpenses, loadLedger]);

  const submitEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evDueId) return;
    setError(null);
    const fd = new FormData();
    fd.append('amountInr', evAmount);
    fd.append('paymentDate', evDate);
    fd.append('methodLabel', evMethod);
    if (evRef) fd.append('referenceNumber', evRef);
    if (evFile) fd.append('file', evFile);

    try {
      await apiFetch(`/rent-dues/${evDueId}/payment-evidence`, {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
      setNotice(
        'Payment record submitted as unverified. Your owner must verify receipt before the due is marked paid.',
      );
      setEvDueId('');
      setEvAmount('');
      setEvRef('');
      setEvFile(null);
      if (selectedTenancyId) loadLedger(selectedTenancyId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    }
  };

  const addExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/students/me/expenses', {
        method: 'POST',
        body: JSON.stringify({
          tenancyId: selectedTenancyId || undefined,
          title: expTitle,
          category: expCategory,
          amountInr: Number(expAmount),
          expenseDate: expDate,
        }),
      });
      setExpTitle('');
      setExpAmount('');
      loadExpenses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add expense');
    }
  };

  const deleteExpense = async (id: string) => {
    await apiFetch(`/students/me/expenses/${id}`, { method: 'DELETE' });
    loadExpenses();
  };

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <Link href="/login" className="nm-btn-primary">Sign in to access NestLedger</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">NestLedger</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track rent dues, submit offline payment evidence, monitor deposits, and manage private expenses.
          </p>
        </div>
        {tenancies.length > 0 && (
          <select
            aria-label="Select tenancy"
            value={selectedTenancyId}
            onChange={(e) => {
              setSelectedTenancyId(e.target.value);
              loadLedger(e.target.value);
            }}
            className="nm-input w-auto"
          >
            {tenancies.map((t) => (
              <option key={t.id} value={t.id}>
                {t.property.title} ({t.room.name})
              </option>
            ))}
          </select>
        )}
      </div>

      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
      {error && <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

      {ledger && (
        <>
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
            <strong>Notice:</strong> {ledger.paymentDisclaimer}
          </div>

          <section className="nm-card p-6">
            <h2 className="text-lg font-bold text-slate-900">Monthly Rent Dues</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Month</th>
                    <th className="py-2 pr-3">Due Date</th>
                    <th className="py-2 pr-3">Expected</th>
                    <th className="py-2 pr-3">Verified Paid</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledger.rentDues.map((d) => (
                    <tr key={d.id}>
                      <td className="py-3 pr-3 font-semibold">{d.periodMonth}</td>
                      <td className="py-3 pr-3">{d.dueDate.slice(0, 10)}</td>
                      <td className="py-3 pr-3">
                        {formatInr(d.adjustedAmountInr)}
                        {d.adjustmentReason && (
                          <span className="block text-[11px] text-slate-500">
                            Adjusted: {d.adjustmentReason}
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-3">{formatInr(d.paidAmountInr)}</td>
                      <td className="py-3 pr-3"><StatusBadge status={d.status} /></td>
                      <td className="py-3">
                        <button
                          type="button"
                          onClick={() => {
                            setEvDueId(d.id);
                            setEvAmount(d.adjustedAmountInr);
                          }}
                          className="font-semibold text-indigo-600 hover:underline"
                        >
                          Submit Payment Evidence
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {evDueId && (
              <form
                onSubmit={submitEvidence}
                className="mt-5 grid gap-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 sm:grid-cols-5"
              >
                <input
                  type="number"
                  step="0.01"
                  required
                  value={evAmount}
                  onChange={(e) => setEvAmount(e.target.value)}
                  placeholder="Amount (₹)"
                  className="nm-input bg-white"
                />
                <input
                  type="date"
                  required
                  value={evDate}
                  onChange={(e) => setEvDate(e.target.value)}
                  className="nm-input bg-white"
                />
                <input
                  required
                  value={evMethod}
                  onChange={(e) => setEvMethod(e.target.value)}
                  placeholder="UPI / Bank / Cash"
                  className="nm-input bg-white"
                />
                <input
                  value={evRef}
                  onChange={(e) => setEvRef(e.target.value)}
                  placeholder="UTR / Reference"
                  className="nm-input bg-white"
                />
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.pdf"
                  onChange={(e) => setEvFile(e.target.files?.[0] || null)}
                  className="text-xs"
                />
                <div className="sm:col-span-5 flex gap-2">
                  <button type="submit" className="nm-btn-primary py-2 text-xs">
                    Submit Offline Payment Record
                  </button>
                  <button
                    type="button"
                    onClick={() => setEvDueId('')}
                    className="nm-btn-secondary py-2 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {ledger.rentDues.some((d) => d.payments.length > 0) && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Recorded Payment Submissions
                </h3>
                <div className="mt-2 space-y-2 text-xs">
                  {ledger.rentDues.flatMap((d) =>
                    d.payments.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stone-50 px-3 py-2"
                      >
                        <div>
                          <StatusBadge status={p.status} />{' '}
                          <span className="ml-2 font-semibold">
                            {formatInr(p.amountInr)}
                          </span>{' '}
                          via {p.methodLabel} on {p.paymentDate.slice(0, 10)}
                          {p.referenceNumber ? ` · Ref: ${p.referenceNumber}` : ''}
                        </div>
                        <div className="flex gap-2">
                          {p.evidences.map((ev) => (
                            <a
                              key={ev.id}
                              href={`${API_BASE_URL}/files/private/payment-evidence/${ev.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="font-semibold text-indigo-600 hover:underline"
                            >
                              {ev.originalName}
                            </a>
                          ))}
                        </div>
                      </div>
                    )),
                  )}
                </div>
              </div>
            )}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            {ledger.securityDeposit && (
              <section className="nm-card p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-slate-900">Security Deposit</h2>
                  <StatusBadge status={ledger.securityDeposit.status} />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg bg-stone-50 p-3">
                    Expected: <strong>{formatInr(ledger.securityDeposit.expectedInr)}</strong>
                  </div>
                  <div className="rounded-lg bg-stone-50 p-3">
                    Held: <strong>{formatInr(ledger.securityDeposit.heldInr)}</strong>
                  </div>
                  <div className="rounded-lg bg-stone-50 p-3">
                    Adjusted: <strong>{formatInr(ledger.securityDeposit.adjustedInr)}</strong>
                  </div>
                  <div className="rounded-lg bg-stone-50 p-3">
                    Refunded: <strong>{formatInr(ledger.securityDeposit.refundedInr)}</strong>
                  </div>
                </div>
                <ul className="mt-4 space-y-1.5 text-xs text-slate-600">
                  {ledger.securityDeposit.transactions.map((t) => (
                    <li key={t.id}>
                      <strong>{t.type}</strong> {formatInr(t.amountInr)} ({t.transactionDate.slice(0, 10)}) — {t.reason}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="nm-card p-6">
              <h2 className="text-lg font-bold text-slate-900">
                Shared Property Bills Allocated to You
              </h2>
              {ledger.sharedBills.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  No shared utility bills allocated for this stay yet.
                </p>
              ) : (
                <ul className="mt-3 space-y-2 text-xs">
                  {ledger.sharedBills.map((b) => (
                    <li
                      key={b.id}
                      className="flex items-center justify-between rounded-lg bg-stone-50 p-3"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {b.utilityBill.title} ({b.utilityBill.billingMonth})
                        </p>
                        <p className="text-slate-500">{b.allocationBasis}</p>
                      </div>
                      <span className="font-bold text-slate-900">
                        {formatInr(b.allocatedAmountInr)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}

      {/* Strictly Private Student Expenses */}
      <section className="nm-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              My Private Independent-Living Expenses
            </h2>
            <p className="text-xs text-slate-500">
              Strictly private to your student account. Owners and co-tenants cannot view these records.
            </p>
          </div>
          <span className="text-sm font-bold text-slate-900">
            Total: {formatInr(expenseTotal)}
          </span>
        </div>

        <form onSubmit={addExpense} className="mt-4 grid gap-2 sm:grid-cols-5">
          <input
            required
            placeholder="Expense title (e.g. Tiffin)"
            value={expTitle}
            onChange={(e) => setExpTitle(e.target.value)}
            className="nm-input"
          />
          <select
            value={expCategory}
            onChange={(e) => setExpCategory(e.target.value)}
            className="nm-input"
          >
            <option value="Groceries">Groceries &amp; Meals</option>
            <option value="Transport">Local Commute</option>
            <option value="Utilities">Internet / Phone</option>
            <option value="Laundry">Laundry &amp; Cleaning</option>
            <option value="Other">Other</option>
          </select>
          <input
            type="number"
            step="0.01"
            required
            placeholder="Amount (₹)"
            value={expAmount}
            onChange={(e) => setExpAmount(e.target.value)}
            className="nm-input"
          />
          <input
            type="date"
            required
            value={expDate}
            onChange={(e) => setExpDate(e.target.value)}
            className="nm-input"
          />
          <button type="submit" className="nm-btn-primary">
            Add Private Expense
          </button>
        </form>

        <div className="mt-4 space-y-2 text-xs">
          {expenses.map((exp) => (
            <div
              key={exp.id}
              className="flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2"
            >
              <div>
                <span className="font-semibold text-slate-900">{exp.title}</span>{' '}
                <span className="text-slate-500">
                  ({exp.category} · {exp.expenseDate.slice(0, 10)})
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-bold text-slate-900">
                  {formatInr(exp.amountInr)}
                </span>
                <button
                  type="button"
                  onClick={() => deleteExpense(exp.id)}
                  aria-label="Delete expense"
                  className="text-rose-600 hover:text-rose-800"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
