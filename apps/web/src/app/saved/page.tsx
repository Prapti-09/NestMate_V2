'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatInr } from '@nestmate/shared';
import { Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface SavedRow {
  id: string;
  propertyId: string;
  savedAt: string;
  property: {
    id: string;
    title: string;
    locality: string;
    pinCode: string;
    propertyType: string;
    status: string;
    isDemo: boolean;
    coverImageUrl: string | null;
    minRentInr: number;
  };
}

export default function SavedPropertiesPage() {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<SavedRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    apiFetch<SavedRow[]>('/saved-properties')
      .then(setItems)
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!authLoading && user) load();
    else if (!authLoading) setLoading(false);
  }, [authLoading, user]);

  const remove = async (propertyId: string) => {
    await apiFetch(`/saved-properties/${propertyId}`, { method: 'DELETE' });
    setItems((prev) => prev.filter((r) => r.propertyId !== propertyId));
  };

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <p className="text-sm text-slate-600">Sign in as a student to view saved properties.</p>
        <Link href="/login" className="mt-4 nm-btn-primary">Sign in</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold text-slate-950">Saved Properties</h1>
      <p className="mt-1 text-sm text-slate-600">
        Shortlisted Mumbai accommodations for comparison.
      </p>

      {loading ? (
        <div className="mt-6 text-sm text-slate-500">Loading saved listings...</div>
      ) : items.length === 0 ? (
        <div className="mt-6 nm-card p-8 text-center">
          <p className="text-sm text-slate-600">No properties saved yet.</p>
          <Link href="/explore" className="mt-4 nm-btn-primary">
            Explore Properties
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((row) => (
            <div key={row.id} className="nm-card flex flex-col justify-between p-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge status={row.property.status} />
                  {row.property.isDemo && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                      Sample
                    </span>
                  )}
                </div>
                <Link
                  href={`/properties/${row.property.id}`}
                  className="mt-3 block text-base font-semibold text-slate-900 hover:text-indigo-700"
                >
                  {row.property.title}
                </Link>
                <p className="mt-1 text-xs text-slate-500">
                  {row.property.locality} · {row.property.pinCode}
                </p>
                <p className="mt-2 text-sm font-bold text-slate-900">
                  From {formatInr(row.property.minRentInr)}/mo
                </p>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                <Link
                  href={`/properties/${row.property.id}`}
                  className="text-xs font-semibold text-indigo-600 hover:underline"
                >
                  View details
                </Link>
                <button
                  type="button"
                  onClick={() => remove(row.propertyId)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
