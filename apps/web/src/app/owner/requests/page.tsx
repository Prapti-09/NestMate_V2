'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatInr, UserRole } from '@nestmate/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface OwnerRequestRow {
  id: string;
  status: string;
  moveInDate: string;
  moveOutDate: string;
  expectedMonths: number;
  studentMessage: string | null;
  student: {
    id: string;
    fullName: string;
    studentProfile: { collegeName: string | null; courseYear: string | null } | null;
  };
  property: { id: string; title: string; locality: string };
  room: { id: string; name: string };
  proposedTerms: Array<{
    id: string;
    version: number;
    monthlyRentInr: string;
    securityDepositInr: string;
    moveInDate: string;
    moveOutDate: string;
    rentDueDay: number;
    isActive: boolean;
  }>;
}

export default function OwnerRequestsPage() {
  const { user, loading: authLoading } = useAuth();
  const [requests, setRequests] = useState<OwnerRequestRow[]>([]);
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [infoMsg, setInfoMsg] = useState<Record<string, string>>({});
  const [termsEditId, setTermsEditId] = useState('');
  const [termsRent, setTermsRent] = useState('');
  const [termsDep, setTermsDep] = useState('');
  const [termsIn, setTermsIn] = useState('');
  const [termsOut, setTermsOut] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    apiFetch<OwnerRequestRow[]>('/owner/requests')
      .then(setRequests)
      .catch(() => {});
  };

  useEffect(() => {
    if (!authLoading && user?.role === UserRole.OWNER) load();
  }, [authLoading, user]);

  const act = async (path: string, body?: unknown, successMsg?: string) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(path, {
        method: 'POST',
        body: body ? JSON.stringify(body) : undefined,
      });
      if (successMsg) setNotice(successMsg);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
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
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-950">Rental Requests</h1>
        <p className="mt-1 text-sm text-slate-600">
          Review applicants, propose terms, or accept for student confirmation. A booking is created only after student agreement.
        </p>
      </div>

      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
      {error && <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

      {requests.length === 0 ? (
        <div className="nm-card p-8 text-center text-sm text-slate-500">
          No rental requests received yet.
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((r) => {
            const activeTerms = r.proposedTerms.find((t) => t.isActive) || r.proposedTerms[0];
            return (
              <div key={r.id} className="nm-card p-6 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <StatusBadge status={r.status} />
                    <h2 className="mt-2 text-base font-bold text-slate-900">
                      {r.student.fullName} — {r.property.title} ({r.room.name})
                    </h2>
                    <p className="text-xs text-slate-600">
                      {r.student.studentProfile?.collegeName || 'Student applicant'} · Dates:{' '}
                      {r.moveInDate.slice(0, 10)} → {r.moveOutDate.slice(0, 10)}
                    </p>
                    {r.studentMessage && (
                      <p className="mt-1 text-xs italic text-slate-600">&ldquo;{r.studentMessage}&rdquo;</p>
                    )}
                  </div>
                  {activeTerms && (
                    <div className="text-right text-xs">
                      <p className="font-bold text-slate-900">
                        Terms v{activeTerms.version}: {formatInr(activeTerms.monthlyRentInr)}/mo
                      </p>
                      <p className="text-slate-500">
                        Deposit: {formatInr(activeTerms.securityDepositInr)}
                      </p>
                    </div>
                  )}
                </div>

                {['PENDING', 'UNDER_REVIEW', 'INFORMATION_REQUESTED'].includes(r.status) && (
                  <div className="space-y-3 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap gap-2">
                      {r.status === 'PENDING' && (
                        <button
                          type="button"
                          onClick={() =>
                            act(`/owner/requests/${r.id}/review`, {}, 'Marked Under Review')
                          }
                          className="nm-btn-secondary py-1.5 text-xs"
                        >
                          Mark Under Review
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setTermsEditId(r.id);
                          setTermsRent(activeTerms?.monthlyRentInr || '15000');
                          setTermsDep(activeTerms?.securityDepositInr || '30000');
                          setTermsIn(r.moveInDate.slice(0, 10));
                          setTermsOut(r.moveOutDate.slice(0, 10));
                        }}
                        className="nm-btn-secondary py-1.5 text-xs"
                      >
                        Propose Terms
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          act(
                            `/owner/requests/${r.id}/accept`,
                            { reason: 'Owner accepted proposed terms' },
                            'Accepted! Waiting for student confirmation.',
                          )
                        }
                        className="nm-btn-primary py-1.5 text-xs"
                      >
                        Accept for Student Confirmation
                      </button>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2 text-xs">
                      <div className="flex gap-2">
                        <input
                          placeholder="Request additional info..."
                          value={infoMsg[r.id] || ''}
                          onChange={(e) =>
                            setInfoMsg((p) => ({ ...p, [r.id]: e.target.value }))
                          }
                          className="nm-input"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            act(
                              `/owner/requests/${r.id}/request-info`,
                              { message: infoMsg[r.id] },
                              'Information request sent.',
                            )
                          }
                          className="nm-btn-secondary shrink-0 py-1.5 text-xs"
                        >
                          Ask Info
                        </button>
                      </div>
                      <div className="flex gap-2">
                        <input
                          placeholder="Rejection reason..."
                          value={rejectReason[r.id] || ''}
                          onChange={(e) =>
                            setRejectReason((p) => ({ ...p, [r.id]: e.target.value }))
                          }
                          className="nm-input"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            act(
                              `/owner/requests/${r.id}/reject`,
                              { reason: rejectReason[r.id] },
                              'Request declined.',
                            )
                          }
                          className="nm-btn-danger shrink-0 py-1.5 text-xs"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {termsEditId === r.id && (
                  <div className="grid gap-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 sm:grid-cols-5 text-xs">
                    <input
                      type="number"
                      value={termsRent}
                      onChange={(e) => setTermsRent(e.target.value)}
                      placeholder="Rent (₹)"
                      className="nm-input bg-white"
                    />
                    <input
                      type="number"
                      value={termsDep}
                      onChange={(e) => setTermsDep(e.target.value)}
                      placeholder="Deposit (₹)"
                      className="nm-input bg-white"
                    />
                    <input
                      type="date"
                      value={termsIn}
                      onChange={(e) => setTermsIn(e.target.value)}
                      className="nm-input bg-white"
                    />
                    <input
                      type="date"
                      value={termsOut}
                      onChange={(e) => setTermsOut(e.target.value)}
                      className="nm-input bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        act(
                          `/owner/requests/${r.id}/propose-terms`,
                          {
                            monthlyRentInr: Number(termsRent),
                            securityDepositInr: Number(termsDep),
                            moveInDate: termsIn,
                            moveOutDate: termsOut,
                            rentDueDay: 5,
                          },
                          'New proposed terms saved.',
                        );
                        setTermsEditId('');
                      }}
                      className="nm-btn-primary"
                    >
                      Save Terms
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
