'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatInr, UserRole } from '@nestmate/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface OwnerOverview {
  totalProperties: number;
  rentableRooms: number;
  availableRooms: number;
  occupiedRooms: number;
  activeTenancies: number;
  upcomingVacancies: number;
  financials: {
    expectedRentInr: number;
    receivedRentInr: number;
    pendingDuesInr: number;
    depositHeldInr: number;
    recordedUtilityExpensesInr: number;
  };
}

export default function OwnerOverviewPage() {
  const { user, loading: authLoading } = useAuth();
  const [overview, setOverview] = useState<OwnerOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || !user || user.role !== UserRole.OWNER) return;
    apiFetch<OwnerOverview>('/owner/overview')
      .then(setOverview)
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load overview'));
  }, [authLoading, user]);

  if (!authLoading && (!user || user.role !== UserRole.OWNER)) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <p className="text-sm text-slate-600">Owner account required.</p>
        <Link href="/login" className="mt-4 nm-btn-primary">Sign in as Owner</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">Owner Property Desk</h1>
          <p className="mt-1 text-sm text-slate-600">
            Occupancy, rental applications, and NestLedger financial summaries for your real properties.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/owner/properties" className="nm-btn-primary">Manage Properties</Link>
          <Link href="/owner/requests" className="nm-btn-secondary">Review Requests</Link>
        </div>
      </div>

      {error && <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

      {overview && (
        <>
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Properties', val: overview.totalProperties },
              { label: 'Rentable Units', val: overview.rentableRooms },
              { label: 'Available Units', val: overview.availableRooms },
              { label: 'Occupied Units', val: overview.occupiedRooms },
              { label: 'Active Tenancies', val: overview.activeTenancies },
              { label: 'Vacancies (30d)', val: overview.upcomingVacancies },
            ].map((k) => (
              <div key={k.label} className="nm-card p-4">
                <p className="text-xs font-semibold text-slate-500">{k.label}</p>
                <p className="mt-2 text-2xl font-bold text-slate-950">{k.val}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { label: 'Expected Rent', val: formatInr(overview.financials.expectedRentInr) },
              { label: 'Verified Received', val: formatInr(overview.financials.receivedRentInr) },
              { label: 'Pending Dues', val: formatInr(overview.financials.pendingDuesInr) },
              { label: 'Deposits Held', val: formatInr(overview.financials.depositHeldInr) },
              { label: 'Recorded Bills', val: formatInr(overview.financials.recordedUtilityExpensesInr) },
            ].map((k) => (
              <div key={k.label} className="nm-card p-4">
                <p className="text-xs font-semibold text-slate-500">{k.label}</p>
                <p className="mt-2 text-xl font-bold text-slate-950">{k.val}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
