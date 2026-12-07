'use client';

import React, { useEffect, useState } from 'react';
import { UserRole } from '@nestmate/shared';
import { API_BASE_URL, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface VerificationItem {
  id: string;
  status: string;
  submissionNote: string | null;
  decisionReason: string | null;
  createdAt: string;
  owner: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    verificationDocuments: Array<{
      id: string;
      documentType: string;
      originalName: string;
    }>;
  };
}

export default function AdminVerificationsPage() {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<VerificationItem[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    apiFetch<VerificationItem[]>('/admin/verifications/owners')
      .then(setItems)
      .catch(() => {});
  };

  useEffect(() => {
    if (!authLoading && user?.role === UserRole.ADMIN) load();
  }, [authLoading, user]);

  const decide = async (
    id: string,
    decision: 'VERIFIED' | 'CHANGES_REQUESTED' | 'REJECTED',
  ) => {
    setError(null);
    const reason = reasons[id]?.trim() || `Admin marked ${decision}`;
    try {
      await apiFetch(`/admin/verifications/owners/${id}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason }),
      });
      setNotice(`Verification updated to ${decision}`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision failed');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <h1 className="text-2xl font-bold text-slate-950">Owner Verification Queue</h1>
      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
      {error && <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

      <div className="space-y-4">
        {items.map((v) => (
          <div key={v.id} className="nm-card p-6 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <StatusBadge status={v.status} />
                <h2 className="mt-2 text-base font-bold text-slate-900">
                  {v.owner.fullName} ({v.owner.email})
                </h2>
                <p className="text-slate-600">Mobile: {v.owner.phone || 'Not provided'}</p>
              </div>
            </div>

            <div className="rounded-xl bg-stone-50 p-3">
              <p className="font-bold text-slate-700">Private Verification Documents</p>
              <ul className="mt-1 space-y-1">
                {v.owner.verificationDocuments.map((d) => (
                  <li key={d.id}>
                    <strong>{d.documentType}</strong>:{' '}
                    <a
                      href={`${API_BASE_URL}/files/private/verification-document/${d.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-600 underline"
                    >
                      {d.originalName}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <input
                placeholder="Decision reason / audit note..."
                value={reasons[v.id] || ''}
                onChange={(e) => setReasons((p) => ({ ...p, [v.id]: e.target.value }))}
                className="nm-input max-w-md"
              />
              <button type="button" onClick={() => decide(v.id, 'VERIFIED')} className="nm-btn-primary py-1.5 text-xs">
                Verify Owner
              </button>
              <button type="button" onClick={() => decide(v.id, 'CHANGES_REQUESTED')} className="nm-btn-secondary py-1.5 text-xs">
                Request Changes
              </button>
              <button type="button" onClick={() => decide(v.id, 'REJECTED')} className="nm-btn-danger py-1.5 text-xs">
                Reject
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
