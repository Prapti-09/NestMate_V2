'use client';

import React, { useEffect, useState } from 'react';
import { UserRole } from '@nestmate/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface AdminReview {
  id: string;
  rating: number;
  title: string;
  comment: string;
  status: string;
  property: { title: string };
  student: { fullName: string };
  reports: Array<{ id: string; reason: string }>;
}

export default function AdminReviewsPage() {
  const { user, loading: authLoading } = useAuth();
  const [reviews, setReviews] = useState<AdminReview[]>([]);

  const load = () => {
    apiFetch<AdminReview[]>('/admin/reviews').then(setReviews).catch(() => {});
  };

  useEffect(() => {
    if (!authLoading && user?.role === UserRole.ADMIN) load();
  }, [authLoading, user]);

  const moderate = async (id: string, status: 'PUBLISHED' | 'HIDDEN' | 'REMOVED') => {
    await apiFetch(`/admin/reviews/${id}/moderate`, {
      method: 'POST',
      body: JSON.stringify({ status, reason: `Admin moderation: ${status}` }),
    });
    load();
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <h1 className="text-2xl font-bold text-slate-950">Review Moderation</h1>
      <div className="space-y-3">
        {reviews.map((r) => (
          <div key={r.id} className="nm-card p-5 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">
                {r.title} ({r.rating}/5) — {r.property.title}
              </span>
              <StatusBadge status={r.status} />
            </div>
            <p className="text-slate-600">{r.comment}</p>
            <p className="text-slate-500">By {r.student.fullName} · Reports: {r.reports.length}</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => moderate(r.id, 'PUBLISHED')} className="nm-btn-secondary py-1 text-xs">
                Publish
              </button>
              <button type="button" onClick={() => moderate(r.id, 'HIDDEN')} className="nm-btn-secondary py-1 text-xs">
                Hide
              </button>
              <button type="button" onClick={() => moderate(r.id, 'REMOVED')} className="nm-btn-danger py-1 text-xs">
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
