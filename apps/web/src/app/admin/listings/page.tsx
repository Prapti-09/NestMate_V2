'use client';

import React, { useEffect, useState } from 'react';
import { formatInr, UserRole } from '@nestmate/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface ModerationListing {
  id: string;
  title: string;
  locality: string;
  pinCode: string;
  addressLine: string;
  propertyType: string;
  status: string;
  lastDecisionReason: string | null;
  owner: { fullName: string; email: string };
  rooms: Array<{ id: string; name: string; monthlyRentInr: string }>;
}

export default function AdminListingsPage() {
  const { user, loading: authLoading } = useAuth();
  const [listings, setListings] = useState<ModerationListing[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    apiFetch<ModerationListing[]>('/admin/listings').then(setListings).catch(() => {});
  };

  useEffect(() => {
    if (!authLoading && user?.role === UserRole.ADMIN) load();
  }, [authLoading, user]);

  const decide = async (
    id: string,
    decision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REJECTED' | 'SUSPENDED',
  ) => {
    setError(null);
    const reason = reasons[id]?.trim() || `Admin listing decision: ${decision}`;
    try {
      await apiFetch(`/admin/listings/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason }),
      });
      setNotice(`Listing updated to ${decision}.`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision failed');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <h1 className="text-2xl font-bold text-slate-950">Property Listing Moderation</h1>
      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
      {error && <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

      <div className="space-y-4">
        {listings.map((l) => (
          <div key={l.id} className="nm-card p-6 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <StatusBadge status={l.status} />
                <h2 className="mt-2 text-base font-bold text-slate-900">{l.title}</h2>
                <p className="text-slate-600">
                  Owner: {l.owner.fullName} ({l.owner.email}) · {l.addressLine}, {l.locality} ({l.pinCode})
                </p>
                <p className="mt-1 text-slate-600">
                  Units:{' '}
                  {l.rooms.map((r) => `${r.name} (${formatInr(r.monthlyRentInr)})`).join(', ')}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <input
                placeholder="Reason / feedback to owner..."
                value={reasons[l.id] || ''}
                onChange={(e) => setReasons((p) => ({ ...p, [l.id]: e.target.value }))}
                className="nm-input max-w-md"
              />
              <button type="button" onClick={() => decide(l.id, 'APPROVED')} className="nm-btn-primary py-1.5 text-xs">
                Approve
              </button>
              <button type="button" onClick={() => decide(l.id, 'CHANGES_REQUESTED')} className="nm-btn-secondary py-1.5 text-xs">
                Request Changes
              </button>
              <button type="button" onClick={() => decide(l.id, 'REJECTED')} className="nm-btn-danger py-1.5 text-xs">
                Reject
              </button>
              <button type="button" onClick={() => decide(l.id, 'SUSPENDED')} className="nm-btn-secondary py-1.5 text-xs text-rose-700">
                Suspend
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
