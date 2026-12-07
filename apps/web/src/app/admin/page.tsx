'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { UserRole } from '@nestmate/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface Analytics {
  studentsCount: number;
  ownersCount: number;
  pendingOwnerVerifications: number;
  pendingListings: number;
  approvedRealListings: number;
  demoListingsCount: number;
  confirmedBookingsCount: number;
  activeTenanciesCount: number;
  openComplaintsCount: number;
}

export default function AdminAnalyticsPage() {
  const { user, loading: authLoading } = useAuth();
  const [data, setData] = useState<Analytics | null>(null);

  useEffect(() => {
    if (!authLoading && user?.role === UserRole.ADMIN) {
      apiFetch<Analytics>('/admin/analytics').then(setData).catch(() => {});
    }
  }, [authLoading, user]);

  if (!authLoading && (!user || user.role !== UserRole.ADMIN)) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <p className="text-sm text-slate-600">Single Super Admin access required.</p>
        <Link href="/login" className="mt-4 nm-btn-primary">Sign in</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-950">Super Admin Operations Console</h1>
        <p className="mt-1 text-sm text-slate-600">
          Platform integrity KPIs (demo inventory is isolated and never counted in real metrics).
        </p>
      </div>

      {user?.mustChangePassword && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs font-semibold text-amber-950">
          Security reminder: Rotate your initial Super Admin password and enable MFA where configured.
        </div>
      )}

      {data && (
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {[
            { label: 'Students', val: data.studentsCount },
            { label: 'Owners', val: data.ownersCount },
            { label: 'Pending Owner Verifs', val: data.pendingOwnerVerifications, href: '/admin/verifications' },
            { label: 'Pending Listings', val: data.pendingListings, href: '/admin/listings' },
            { label: 'Approved Real Listings', val: data.approvedRealListings },
            { label: 'Confirmed Bookings (Real)', val: data.confirmedBookingsCount },
            { label: 'Active Tenancies (Real)', val: data.activeTenanciesCount },
            { label: 'Open Complaints', val: data.openComplaintsCount, href: '/admin/complaints' },
            { label: 'Isolated Sample Listings', val: data.demoListingsCount },
          ].map((item) => (
            <div key={item.label} className="nm-card p-4">
              <p className="text-xs font-semibold text-slate-500">{item.label}</p>
              <p className="mt-2 text-2xl font-bold text-slate-950">{item.val}</p>
              {item.href && (
                <Link href={item.href} className="mt-2 inline-block text-xs font-semibold text-indigo-600 hover:underline">
                  Review queue →
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
