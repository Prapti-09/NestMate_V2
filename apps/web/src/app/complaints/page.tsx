'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface ComplaintItem {
  id: string;
  complaintCode: string;
  category: string;
  subjectType: string;
  title: string;
  description: string;
  status: string;
  resolutionSummary: string | null;
  createdAt: string;
}

function ComplaintsContent() {
  const { user, loading: authLoading } = useAuth();
  const params = useSearchParams();

  const [category, setCategory] = useState('FAKE_LISTING');
  const [subjectType, setSubjectType] = useState(
    params.get('subjectType') || 'PROPERTY',
  );
  const [subjectId, setSubjectId] = useState(params.get('subjectId') || '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [items, setItems] = useState<ComplaintItem[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    apiFetch<ComplaintItem[]>('/complaints/me')
      .then(setItems)
      .catch(() => {});
  };

  useEffect(() => {
    if (!authLoading && user) load();
  }, [authLoading, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const created = await apiFetch<ComplaintItem>('/complaints', {
        method: 'POST',
        body: JSON.stringify({
          category,
          subjectType,
          subjectId: subjectId.trim() || undefined,
          title,
          description,
        }),
      });
      if (file) {
        const fd = new FormData();
        fd.append('file', file);
        await apiFetch(`/complaints/${created.id}/evidence`, {
          method: 'POST',
          body: fd,
          isFormData: true,
        });
      }
      setNotice(`Complaint ${created.complaintCode} submitted for admin review.`);
      setTitle('');
      setDescription('');
      setFile(null);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to file complaint');
    }
  };

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <Link href="/login" className="nm-btn-primary">Sign in to report an issue</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-950">Complaints &amp; Safety Reports</h1>
        <p className="mt-1 text-sm text-slate-600">
          Report misleading listings, harassment, inappropriate messages, or misuse. Your complainant identity is protected.
        </p>
      </div>

      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
      {error && <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

      <form onSubmit={handleSubmit} className="nm-card p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">Submit a New Report</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="nm-label">Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="nm-input">
              <option value="FAKE_LISTING">Fake Listing</option>
              <option value="MISLEADING_DETAILS">Misleading Details</option>
              <option value="SUSPICIOUS_BEHAVIOUR">Suspicious Behaviour</option>
              <option value="HARASSMENT">Harassment</option>
              <option value="INAPPROPRIATE_MESSAGE">Inappropriate Message</option>
              <option value="FINANCIAL_DISPUTE">Financial Dispute</option>
              <option value="PLATFORM_MISUSE">Platform Misuse</option>
            </select>
          </div>
          <div>
            <label className="nm-label">Subject Type</label>
            <select value={subjectType} onChange={(e) => setSubjectType(e.target.value)} className="nm-input">
              <option value="PROPERTY">Property</option>
              <option value="USER">User</option>
              <option value="MESSAGE">Message</option>
              <option value="REVIEW">Review</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div>
            <label className="nm-label">Reference ID (Optional)</label>
            <input value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="nm-input" />
          </div>
        </div>
        <div>
          <label className="nm-label">Title</label>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} className="nm-input" />
        </div>
        <div>
          <label className="nm-label">Detailed Description</label>
          <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="nm-input" />
        </div>
        <div>
          <label className="nm-label">Optional Private Evidence (PDF / Image)</label>
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.pdf"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="text-xs"
          />
        </div>
        <button type="submit" className="nm-btn-primary">Submit Complaint</button>
      </form>

      <div className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">My Submitted Complaints ({items.length})</h2>
        {items.map((c) => (
          <div key={c.id} className="nm-card p-5 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">{c.complaintCode} · {c.title}</span>
              <StatusBadge status={c.status} />
            </div>
            <p className="text-slate-600">{c.description}</p>
            {c.resolutionSummary && (
              <p className="rounded-lg bg-stone-50 p-2 text-slate-800">
                <strong>Resolution:</strong> {c.resolutionSummary}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ComplaintsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm">Loading...</div>}>
      <ComplaintsContent />
    </Suspense>
  );
}
