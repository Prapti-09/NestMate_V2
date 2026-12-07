'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { formatInr, UserRole } from '@nestmate/shared';
import { API_BASE_URL, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface OwnerTenancyOpt {
  id: string;
  property: { id: string; title: string };
  room: { name: string };
  student: { fullName: string };
}

interface LedgerData {
  rentDues: Array<{
    id: string;
    periodMonth: string;
    adjustedAmountInr: string;
    paidAmountInr: string;
    status: string;
    payments: Array<{
      id: string;
      amountInr: string;
      methodLabel: string;
      paymentDate: string;
      status: string;
      evidences: Array<{ id: string; originalName: string }>;
    }>;
  }>;
  securityDeposit: {
    expectedInr: string;
    heldInr: string;
    refundedInr: string;
    status: string;
  } | null;
}

export default function OwnerRentAndBillsPage() {
  const { user, loading: authLoading } = useAuth();
  const [tenancies, setTenancies] = useState<OwnerTenancyOpt[]>([]);
  const [selectedTenancyId, setSelectedTenancyId] = useState('');
  const [ledger, setLedger] = useState<LedgerData | null>(null);
  const [bills, setBills] = useState<
    Array<{ id: string; title: string; billingMonth: string; totalAmountInr: string; allocationRule: string }>
  >([]);

  const [depType, setDepType] = useState('RECEIVED');
  const [depAmt, setDepAmt] = useState('');
  const [depReason, setDepReason] = useState('');

  const [billTitle, setBillTitle] = useState('');
  const [billAmt, setBillAmt] = useState('');
  const [billMonth, setBillMonth] = useState(new Date().toISOString().slice(0, 7));

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadLedger = useCallback(async (tid: string) => {
    const res = await apiFetch<LedgerData>(`/tenancies/${tid}/ledger`);
    setLedger(res);
  }, []);

  useEffect(() => {
    if (authLoading || user?.role !== UserRole.OWNER) return;
    apiFetch<OwnerTenancyOpt[]>('/owner/tenancies')
      .then((rows) => {
        setTenancies(rows);
        if (rows[0]) {
          setSelectedTenancyId(rows[0].id);
          loadLedger(rows[0].id);
        }
      })
      .catch(() => {});
    apiFetch<typeof bills>('/owner/bills').then(setBills).catch(() => {});
  }, [authLoading, user, loadLedger]);

  const verifyPayment = async (
    paymentId: string,
    decision: 'VERIFY' | 'DISPUTE' | 'REJECT',
  ) => {
    setError(null);
    await apiFetch(`/rent-payments/${paymentId}/verify`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    setNotice(`Payment marked ${decision}.`);
    if (selectedTenancyId) loadLedger(selectedTenancyId);
  };

  const addDepositTxn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTenancyId) return;
    setError(null);
    try {
      await apiFetch(`/tenancies/${selectedTenancyId}/deposit/transactions`, {
        method: 'POST',
        body: JSON.stringify({
          type: depType,
          amountInr: Number(depAmt),
          transactionDate: new Date().toISOString().slice(0, 10),
          reason: depReason,
        }),
      });
      setNotice('Deposit transaction recorded.');
      setDepAmt('');
      setDepReason('');
      loadLedger(selectedTenancyId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    }
  };

  const createEqualBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetTenancy = tenancies.find((t) => t.id === selectedTenancyId);
    if (!targetTenancy) return;
    const samePropTenancies = tenancies.filter(
      (t) => t.property.id === targetTenancy.property.id,
    );
    setError(null);
    try {
      await apiFetch('/owner/bills', {
        method: 'POST',
        body: JSON.stringify({
          propertyId: targetTenancy.property.id,
          title: billTitle,
          category: 'Electricity',
          billingMonth: billMonth,
          totalAmountInr: Number(billAmt),
          dueDate: new Date().toISOString().slice(0, 10),
          allocationRule: 'EQUAL_SPLIT',
          allocations: samePropTenancies.map((t) => ({ tenancyId: t.id })),
        }),
      });
      setNotice('Shared utility bill created and allocated.');
      setBillTitle('');
      setBillAmt('');
      const updatedBills = await apiFetch<typeof bills>('/owner/bills');
      setBills(updatedBills);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create bill');
    }
  };

  if (!authLoading && (!user || user.role !== UserRole.OWNER)) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <Link href="/login" className="nm-btn-primary">Sign in as Owner</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">Rent Management &amp; Shared Bills</h1>
          <p className="mt-1 text-sm text-slate-600">
            Verify student payment evidence, manage security deposit transactions, and allocate property bills.
          </p>
        </div>
        {tenancies.length > 0 && (
          <select
            value={selectedTenancyId}
            onChange={(e) => {
              setSelectedTenancyId(e.target.value);
              loadLedger(e.target.value);
            }}
            className="nm-input w-auto"
          >
            {tenancies.map((t) => (
              <option key={t.id} value={t.id}>
                {t.student.fullName} — {t.property.title} ({t.room.name})
              </option>
            ))}
          </select>
        )}
      </div>

      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
      {error && <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

      {ledger && (
        <>
          <section className="nm-card p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-900">Rent Dues &amp; Payment Verification</h2>
            {ledger.rentDues.map((d) => (
              <div key={d.id} className="rounded-xl border border-slate-200 p-4 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">
                    {d.periodMonth} — Expected {formatInr(d.adjustedAmountInr)} · Verified Paid{' '}
                    {formatInr(d.paidAmountInr)}
                  </span>
                  <StatusBadge status={d.status} />
                </div>
                {d.payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stone-50 px-3 py-2"
                  >
                    <div>
                      <StatusBadge status={p.status} />{' '}
                      <span className="ml-1 font-semibold">{formatInr(p.amountInr)}</span> via{' '}
                      {p.methodLabel} ({p.paymentDate.slice(0, 10)})
                      {p.evidences.map((ev) => (
                        <a
                          key={ev.id}
                          href={`${API_BASE_URL}/files/private/payment-evidence/${ev.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="ml-2 text-indigo-600 underline"
                        >
                          {ev.originalName}
                        </a>
                      ))}
                    </div>
                    {p.status === 'RECORDED_UNVERIFIED' && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => verifyPayment(p.id, 'VERIFY')}
                          className="nm-btn-primary py-1 text-xs"
                        >
                          Mark Received
                        </button>
                        <button
                          type="button"
                          onClick={() => verifyPayment(p.id, 'DISPUTE')}
                          className="nm-btn-secondary py-1 text-xs"
                        >
                          Dispute
                        </button>
                        <button
                          type="button"
                          onClick={() => verifyPayment(p.id, 'REJECT')}
                          className="nm-btn-danger py-1 text-xs"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <form onSubmit={addDepositTxn} className="nm-card p-6 space-y-3 text-xs">
              <h2 className="text-base font-bold text-slate-900">
                Security Deposit Ledger ({ledger.securityDeposit?.status})
              </h2>
              <p className="text-slate-600">
                Expected: {formatInr(ledger.securityDeposit?.expectedInr || 0)} · Held:{' '}
                {formatInr(ledger.securityDeposit?.heldInr || 0)}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <select value={depType} onChange={(e) => setDepType(e.target.value)} className="nm-input">
                  <option value="RECEIVED">Received</option>
                  <option value="DEDUCTION">Deduction</option>
                  <option value="ADJUSTMENT">Adjustment</option>
                  <option value="REFUND">Refund</option>
                </select>
                <input
                  type="number"
                  required
                  placeholder="Amount (₹)"
                  value={depAmt}
                  onChange={(e) => setDepAmt(e.target.value)}
                  className="nm-input"
                />
              </div>
              <input
                required
                placeholder="Reason / transaction note"
                value={depReason}
                onChange={(e) => setDepReason(e.target.value)}
                className="nm-input"
              />
              <button type="submit" className="nm-btn-primary">Record Deposit Entry</button>
            </form>

            <form onSubmit={createEqualBill} className="nm-card p-6 space-y-3 text-xs">
              <h2 className="text-base font-bold text-slate-900">
                Allocate Shared Utility Bill (Equal Split)
              </h2>
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  placeholder="Bill title (e.g. MSEB Nov)"
                  value={billTitle}
                  onChange={(e) => setBillTitle(e.target.value)}
                  className="nm-input"
                />
                <input
                  type="month"
                  required
                  value={billMonth}
                  onChange={(e) => setBillMonth(e.target.value)}
                  className="nm-input"
                />
                <input
                  type="number"
                  required
                  placeholder="Total (₹)"
                  value={billAmt}
                  onChange={(e) => setBillAmt(e.target.value)}
                  className="nm-input"
                />
              </div>
              <button type="submit" className="nm-btn-primary">Create &amp; Allocate Bill</button>
              <ul className="mt-3 space-y-1 text-slate-600">
                {bills.map((b) => (
                  <li key={b.id}>
                    {b.title} ({b.billingMonth}) — {formatInr(b.totalAmountInr)} ({b.allocationRule})
                  </li>
                ))}
              </ul>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
