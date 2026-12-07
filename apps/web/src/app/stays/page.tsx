'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatInr } from '@nestmate/shared';
import { API_BASE_URL, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface TenancyItem {
  id: string;
  status: string;
  startDate: string;
  endDate: string;
  monthlyRentInr: string;
  securityDepositInr: string;
  property: {
    id: string;
    title: string;
    locality: string;
    pinCode: string;
    addressLine: string;
  };
  room: { id: string; name: string; occupancyType: string };
  owner: {
    id: string;
    fullName: string;
    ownerProfile: { displayName: string } | null;
  };
  cancellations: Array<{
    id: string;
    requestedById: string;
    proposedEndDate: string;
    reason: string;
    status: string;
    responseNote: string | null;
  }>;
  documents: Array<{
    id: string;
    title: string;
    documentType: string;
    originalName: string;
  }>;
  review: { id: string; rating: number } | null;
}

export default function StudentStaysPage() {
  const { user, loading: authLoading } = useAuth();
  const [tenancies, setTenancies] = useState<TenancyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancelDate, setCancelDate] = useState<Record<string, string>>({});
  const [cancelReason, setCancelReason] = useState<Record<string, string>>({});
  const [reviewForm, setReviewForm] = useState<
    Record<string, { rating: number; title: string; comment: string }>
  >({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    apiFetch<TenancyItem[]>('/students/me/tenancies')
      .then(setTenancies)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!authLoading && user) load();
    else if (!authLoading) setLoading(false);
  }, [authLoading, user]);

  const submitCancellation = async (tenancyId: string) => {
    setError(null);
    try {
      await apiFetch(`/tenancies/${tenancyId}/cancellations`, {
        method: 'POST',
        body: JSON.stringify({
          proposedEndDate: cancelDate[tenancyId],
          reason: cancelReason[tenancyId],
        }),
      });
      setNotice('Cancellation / early move-out request submitted.');
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to submit cancellation');
    }
  };

  const respondCancellation = async (
    cancellationId: string,
    decision: 'AGREE' | 'DECLINE' | 'DISPUTE',
  ) => {
    setError(null);
    try {
      await apiFetch(`/cancellations/${cancellationId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setNotice(`Cancellation response recorded (${decision}).`);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to respond');
    }
  };

  const submitReview = async (tenancyId: string) => {
    const f = reviewForm[tenancyId] || { rating: 5, title: '', comment: '' };
    setError(null);
    try {
      await apiFetch('/reviews', {
        method: 'POST',
        body: JSON.stringify({
          tenancyId,
          rating: Number(f.rating),
          title: f.title,
          comment: f.comment,
        }),
      });
      setNotice('Review published!');
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to submit review');
    }
  };

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <Link href="/login" className="nm-btn-primary">Sign in to view My Stay</Link>
      </div>
    );
  }

  const currentStays = tenancies.filter((t) =>
    ['SCHEDULED', 'ACTIVE'].includes(t.status),
  );
  const pastStays = tenancies.filter((t) =>
    ['COMPLETED', 'CANCELLED'].includes(t.status),
  );

  const renderTenancy = (t: TenancyItem) => (
    <div key={t.id} className="nm-card p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <StatusBadge status={t.status} />
          <h3 className="mt-2 text-lg font-bold text-slate-900">
            {t.property.title} — {t.room.name}
          </h3>
          <p className="text-xs text-slate-600">
            Address: {t.property.addressLine}, {t.property.locality} ({t.property.pinCode})
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Dates: {t.startDate.slice(0, 10)} → {t.endDate.slice(0, 10)} · Owner:{' '}
            {t.owner.ownerProfile?.displayName || t.owner.fullName}
          </p>
        </div>
        <div className="text-right">
          <p className="text-sm font-bold text-slate-900">
            {formatInr(t.monthlyRentInr)}/mo
          </p>
          <p className="text-xs text-slate-500">
            Deposit: {formatInr(t.securityDepositInr)}
          </p>
          <Link href="/ledger" className="mt-2 inline-block text-xs font-semibold text-indigo-600 hover:underline">
            Open NestLedger →
          </Link>
        </div>
      </div>

      {t.documents.length > 0 && (
        <div className="rounded-xl bg-stone-50 p-3 text-xs">
          <p className="font-bold text-slate-800">Tenancy Documents (Protected)</p>
          <ul className="mt-1.5 space-y-1">
            {t.documents.map((d) => (
              <li key={d.id}>
                <a
                  href={`${API_BASE_URL}/files/private/tenancy-document/${d.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-indigo-600 hover:underline"
                >
                  {d.title} ({d.originalName})
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {t.cancellations.length > 0 && (
        <div className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs">
          <p className="font-bold text-slate-800">Cancellation / Move-Out Requests</p>
          {t.cancellations.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <StatusBadge status={c.status} />{' '}
                <span>
                  Proposed end: {c.proposedEndDate.slice(0, 10)} — {c.reason}
                </span>
              </div>
              {c.status === 'PENDING' && c.requestedById !== user?.id && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => respondCancellation(c.id, 'AGREE')}
                    className="nm-btn-primary py-1 text-xs"
                  >
                    Agree
                  </button>
                  <button
                    type="button"
                    onClick={() => respondCancellation(c.id, 'DECLINE')}
                    className="nm-btn-secondary py-1 text-xs"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    onClick={() => respondCancellation(c.id, 'DISPUTE')}
                    className="nm-btn-danger py-1 text-xs"
                  >
                    Dispute
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {['SCHEDULED', 'ACTIVE'].includes(t.status) && (
        <div className="rounded-xl border border-slate-200 bg-stone-50 p-4 text-xs">
          <p className="font-bold text-slate-800">Request Early Move-Out / Cancellation</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <input
              type="date"
              value={cancelDate[t.id] || ''}
              onChange={(e) => setCancelDate((p) => ({ ...p, [t.id]: e.target.value }))}
              className="nm-input bg-white"
            />
            <input
              placeholder="Reason for cancellation/move-out"
              value={cancelReason[t.id] || ''}
              onChange={(e) => setCancelReason((p) => ({ ...p, [t.id]: e.target.value }))}
              className="nm-input bg-white sm:col-span-2"
            />
          </div>
          <button
            type="button"
            onClick={() => submitCancellation(t.id)}
            className="mt-2 nm-btn-secondary py-1.5 text-xs"
          >
            Submit Cancellation Request
          </button>
        </div>
      )}

      {t.status === 'COMPLETED' && !t.review && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 text-xs">
          <p className="font-bold text-indigo-950">Leave a Verified Tenancy Review</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-4">
            <select
              value={reviewForm[t.id]?.rating ?? 5}
              onChange={(e) =>
                setReviewForm((p) => ({
                  ...p,
                  [t.id]: {
                    rating: Number(e.target.value),
                    title: p[t.id]?.title || '',
                    comment: p[t.id]?.comment || '',
                  },
                }))
              }
              className="nm-input bg-white"
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>{n} / 5 Stars</option>
              ))}
            </select>
            <input
              placeholder="Review headline"
              value={reviewForm[t.id]?.title || ''}
              onChange={(e) =>
                setReviewForm((p) => ({
                  ...p,
                  [t.id]: {
                    rating: p[t.id]?.rating ?? 5,
                    title: e.target.value,
                    comment: p[t.id]?.comment || '',
                  },
                }))
              }
              className="nm-input bg-white sm:col-span-3"
            />
          </div>
          <textarea
            rows={2}
            placeholder="Share your honest experience..."
            value={reviewForm[t.id]?.comment || ''}
            onChange={(e) =>
              setReviewForm((p) => ({
                ...p,
                [t.id]: {
                  rating: p[t.id]?.rating ?? 5,
                  title: p[t.id]?.title || '',
                  comment: e.target.value,
                },
              }))
            }
            className="mt-2 nm-input bg-white"
          />
          <button
            type="button"
            onClick={() => submitReview(t.id)}
            className="mt-2 nm-btn-primary py-1.5 text-xs"
          >
            Submit Review
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-950">My Stay</h1>
        <p className="mt-1 text-sm text-slate-600">
          Current and past verified tenancies, documents, and structured move-out workflows.
        </p>
      </div>

      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
      {error && <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

      {loading ? (
        <div className="text-sm text-slate-500">Loading tenancies...</div>
      ) : (
        <>
          <section className="space-y-4">
            <h2 className="text-lg font-bold text-slate-900">
              Current &amp; Scheduled Stays ({currentStays.length})
            </h2>
            {currentStays.length === 0 ? (
              <div className="nm-card p-6 text-sm text-slate-500">
                No active or scheduled stays right now.
              </div>
            ) : (
              currentStays.map(renderTenancy)
            )}
          </section>

          <section className="space-y-4">
            <h2 className="text-lg font-bold text-slate-900">
              Past Stays ({pastStays.length})
            </h2>
            {pastStays.length === 0 ? (
              <div className="nm-card p-6 text-sm text-slate-500">
                No completed or cancelled past stays.
              </div>
            ) : (
              pastStays.map(renderTenancy)
            )}
          </section>
        </>
      )}
    </div>
  );
}
