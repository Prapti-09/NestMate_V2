'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatInr, UserRole } from '@nestmate/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface OwnerTenancy {
  id: string;
  status: string;
  startDate: string;
  endDate: string;
  monthlyRentInr: string;
  securityDepositInr: string;
  property: { id: string; title: string; locality: string };
  room: { id: string; name: string };
  student: { id: string; fullName: string };
  cancellations: Array<{
    id: string;
    requestedById: string;
    proposedEndDate: string;
    reason: string;
    status: string;
  }>;
}

export default function OwnerTenantsPage() {
  const { user, loading: authLoading } = useAuth();
  const [tenancies, setTenancies] = useState<OwnerTenancy[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    apiFetch<OwnerTenancy[]>('/owner/tenancies')
      .then(setTenancies)
      .catch(() => {});
  };

  useEffect(() => {
    if (!authLoading && user?.role === UserRole.OWNER) load();
  }, [authLoading, user]);

  const act = async (path: string, body?: unknown, msg?: string) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(path, {
        method: 'POST',
        body: body ? JSON.stringify(body) : undefined,
      });
      if (msg) setNotice(msg);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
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
        <h1 className="text-2xl font-bold text-slate-950">My Tenants &amp; Occupancy</h1>
        <p className="mt-1 text-sm text-slate-600">
          Record move-in and move-out handovers and handle cancellation requests.
        </p>
      </div>

      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
      {error && <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

      {tenancies.length === 0 ? (
        <div className="nm-card p-8 text-center text-sm text-slate-500">
          No confirmed tenancies yet.
        </div>
      ) : (
        <div className="space-y-4">
          {tenancies.map((t) => (
            <div key={t.id} className="nm-card p-6 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <StatusBadge status={t.status} />
                  <h2 className="mt-2 text-base font-bold text-slate-900">
                    {t.student.fullName} · {t.property.title} ({t.room.name})
                  </h2>
                  <p className="text-xs text-slate-600">
                    {t.startDate.slice(0, 10)} → {t.endDate.slice(0, 10)} · Rent{' '}
                    {formatInr(t.monthlyRentInr)}/mo
                  </p>
                </div>
                <div className="flex gap-2">
                  {t.status === 'SCHEDULED' && (
                    <button
                      type="button"
                      onClick={() => act(`/tenancies/${t.id}/move-in`, {}, 'Tenant moved in; room marked occupied.')}
                      className="nm-btn-primary py-1.5 text-xs"
                    >
                      Record Move-In
                    </button>
                  )}
                  {t.status === 'ACTIVE' && (
                    <button
                      type="button"
                      onClick={() => act(`/tenancies/${t.id}/move-out`, {}, 'Move-out recorded; financial history preserved.')}
                      className="nm-btn-secondary py-1.5 text-xs"
                    >
                      Record Move-Out
                    </button>
                  )}
                  <Link href="/owner/rent" className="nm-btn-secondary py-1.5 text-xs">
                    Open Rent Ledger
                  </Link>
                </div>
              </div>

              {t.cancellations.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-50 p-3 text-xs">
                  <div>
                    <StatusBadge status={c.status} />{' '}
                    <span>Proposed end: {c.proposedEndDate.slice(0, 10)} — {c.reason}</span>
                  </div>
                  {c.status === 'PENDING' && c.requestedById !== user?.id && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => act(`/cancellations/${c.id}/respond`, { decision: 'AGREE' }, 'Cancellation agreed')}
                        className="nm-btn-primary py-1 text-xs"
                      >
                        Agree
                      </button>
                      <button
                        type="button"
                        onClick={() => act(`/cancellations/${c.id}/respond`, { decision: 'DECLINE' }, 'Cancellation declined')}
                        className="nm-btn-secondary py-1 text-xs"
                      >
                        Decline
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
