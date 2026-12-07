'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatInr } from '@nestmate/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface RequestRow {
  id: string;
  status: string;
  moveInDate: string;
  moveOutDate: string;
  expectedMonths: number;
  ownerAcceptExpiresAt: string | null;
  property: { id: string; title: string; locality: string; pinCode: string };
  room: { id: string; name: string; occupancyType: string };
  proposedTerms: Array<{
    id: string;
    version: number;
    monthlyRentInr: string;
    securityDepositInr: string;
    moveInDate: string;
    moveOutDate: string;
    rentDueDay: number;
    additionalTerms: string | null;
    isActive: boolean;
  }>;
  history: Array<{
    id: string;
    newStatus: string;
    reason: string | null;
    createdAt: string;
  }>;
  booking: { id: string; status: string; tenancy?: { id: string } | null } | null;
}

export default function StudentRequestsPage() {
  const { user, loading: authLoading } = useAuth();
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [infoReply, setInfoReply] = useState<Record<string, string>>({});
  const [agreedMap, setAgreedMap] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    apiFetch<RequestRow[]>('/students/me/requests')
      .then(setRequests)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!authLoading && user) load();
    else if (!authLoading) setLoading(false);
  }, [authLoading, user]);

  const handleWithdraw = async (id: string) => {
    setError(null);
    try {
      await apiFetch(`/requests/${id}/withdraw`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Withdrawn by student via dashboard' }),
      });
      setNotice('Rental request withdrawn.');
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to withdraw');
    }
  };

  const handleInfoReply = async (id: string) => {
    const msg = infoReply[id]?.trim();
    if (!msg) return;
    setError(null);
    try {
      await apiFetch(`/requests/${id}/respond-info`, {
        method: 'POST',
        body: JSON.stringify({ message: msg }),
      });
      setNotice('Response submitted to owner.');
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to submit response');
    }
  };

  const handleConfirmTerms = async (requestId: string, termsId: string) => {
    setError(null);
    try {
      await apiFetch(`/requests/${requestId}/confirm-terms`, {
        method: 'POST',
        body: JSON.stringify({ termsId, agreed: true }),
      });
      setNotice('Mutual confirmation complete! Booking & tenancy created.');
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not confirm booking');
    }
  };

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <p className="text-sm text-slate-600">Sign in to manage your rental requests.</p>
        <Link href="/login" className="mt-4 nm-btn-primary">Sign in</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold text-slate-950">My Rental Requests</h1>
      <p className="mt-1 text-sm text-slate-600">
        Track review status, answer owner questions, and confirm proposed terms to finalize bookings.
      </p>

      {notice && (
        <div className="mt-4 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-6 text-sm text-slate-500">Loading requests...</div>
      ) : requests.length === 0 ? (
        <div className="mt-6 nm-card p-8 text-center">
          <p className="text-sm text-slate-600">You have not submitted any rental requests yet.</p>
          <Link href="/explore" className="mt-4 nm-btn-primary">Browse Stays</Link>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {requests.map((req) => {
            const activeTerms =
              req.proposedTerms.find((t) => t.isActive) || req.proposedTerms[0];
            const canWithdraw = [
              'PENDING',
              'UNDER_REVIEW',
              'INFORMATION_REQUESTED',
              'AWAITING_STUDENT_CONFIRMATION',
            ].includes(req.status);

            return (
              <div key={req.id} className="nm-card p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={req.status} />
                      <span className="text-xs text-slate-500">
                        {req.moveInDate.slice(0, 10)} → {req.moveOutDate.slice(0, 10)} ({req.expectedMonths} mo)
                      </span>
                    </div>
                    <Link
                      href={`/properties/${req.property.id}`}
                      className="mt-2 block text-lg font-bold text-slate-900 hover:text-indigo-700"
                    >
                      {req.property.title}
                    </Link>
                    <p className="text-xs text-slate-600">
                      Unit: {req.room.name} · {req.property.locality} ({req.property.pinCode})
                    </p>
                  </div>
                  {canWithdraw && (
                    <button
                      type="button"
                      onClick={() => handleWithdraw(req.id)}
                      className="nm-btn-secondary py-1.5 text-xs text-rose-600"
                    >
                      Withdraw Request
                    </button>
                  )}
                </div>

                {activeTerms && (
                  <div className="mt-4 rounded-xl border border-slate-200 bg-stone-50 p-4 text-xs">
                    <p className="font-bold text-slate-900">
                      Proposed Terms (v{activeTerms.version})
                    </p>
                    <p className="mt-1 text-slate-700">
                      Monthly Rent: <strong>{formatInr(activeTerms.monthlyRentInr)}</strong> · Security Deposit:{' '}
                      <strong>{formatInr(activeTerms.securityDepositInr)}</strong> · Due Day: {activeTerms.rentDueDay}th of month
                    </p>
                    {activeTerms.additionalTerms && (
                      <p className="mt-1 text-slate-600">Notes: {activeTerms.additionalTerms}</p>
                    )}
                  </div>
                )}

                {req.status === 'INFORMATION_REQUESTED' && (
                  <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <p className="text-xs font-bold text-amber-900">
                      Owner requested more information
                    </p>
                    <div className="mt-2 flex gap-2">
                      <input
                        value={infoReply[req.id] || ''}
                        onChange={(e) =>
                          setInfoReply((p) => ({ ...p, [req.id]: e.target.value }))
                        }
                        placeholder="Type your response..."
                        className="nm-input bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleInfoReply(req.id)}
                        className="nm-btn-primary shrink-0"
                      >
                        Send Reply
                      </button>
                    </div>
                  </div>
                )}

                {req.status === 'AWAITING_STUDENT_CONFIRMATION' && activeTerms && (
                  <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
                    <p className="text-xs font-bold text-indigo-950">
                      Owner accepted your request! Confirm proposed terms to create your booking.
                    </p>
                    {req.ownerAcceptExpiresAt && (
                      <p className="mt-1 text-[11px] text-indigo-800">
                        Offer expires at: {new Date(req.ownerAcceptExpiresAt).toLocaleString()}
                      </p>
                    )}
                    <label className="mt-3 flex items-center gap-2 text-xs text-indigo-950">
                      <input
                        type="checkbox"
                        checked={Boolean(agreedMap[req.id])}
                        onChange={(e) =>
                          setAgreedMap((p) => ({ ...p, [req.id]: e.target.checked }))
                        }
                      />
                      <span>
                        I have reviewed and explicitly agree to Proposed Terms v{activeTerms.version} ({formatInr(activeTerms.monthlyRentInr)}/mo).
                      </span>
                    </label>
                    <button
                      type="button"
                      disabled={!agreedMap[req.id]}
                      onClick={() => handleConfirmTerms(req.id, activeTerms.id)}
                      className="mt-3 nm-btn-primary"
                    >
                      Confirm Terms &amp; Finalize Booking
                    </button>
                  </div>
                )}

                {req.booking?.tenancy && (
                  <div className="mt-4 flex items-center justify-between rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900">
                    <span className="font-semibold">Booking confirmed &amp; tenancy scheduled.</span>
                    <Link href="/stays" className="font-bold underline">
                      Open My Stay →
                    </Link>
                  </div>
                )}

                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Status History
                  </p>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                    {req.history.map((h) => (
                      <li key={h.id}>
                        <span className="font-semibold">{h.newStatus.replace(/_/g, ' ')}</span>
                        {h.reason ? ` — ${h.reason}` : ''} ({new Date(h.createdAt).toLocaleString()})
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
