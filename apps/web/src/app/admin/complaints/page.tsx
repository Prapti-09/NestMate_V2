'use client';

import React, { useEffect, useState } from 'react';
import { UserRole } from '@nestmate/shared';
import { API_BASE_URL, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface AdminComplaint {
  id: string;
  complaintCode: string;
  category: string;
  subjectType: string;
  subjectId: string | null;
  title: string;
  description: string;
  status: string;
  reporter: { fullName: string; email: string; role: string };
  evidence: Array<{ id: string; originalName: string }>;
}

export default function AdminComplaintsPage() {
  const { user, loading: authLoading } = useAuth();
  const [complaints, setComplaints] = useState<AdminComplaint[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const load = () => {
    apiFetch<AdminComplaint[]>('/admin/complaints').then(setComplaints).catch(() => {});
  };

  useEffect(() => {
    if (!authLoading && user?.role === UserRole.ADMIN) load();
  }, [authLoading, user]);

  const updateStatus = async (id: string, status: string) => {
    await apiFetch(`/admin/complaints/${id}/decision`, {
      method: 'POST',
      body: JSON.stringify({
        status,
        adminNote: notes[id] || `Status changed to ${status}`,
        resolutionSummary: notes[id] || undefined,
      }),
    });
    setNotice(`Complaint updated to ${status}`);
    load();
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <h1 className="text-2xl font-bold text-slate-950">Complaints &amp; Safety Triage</h1>
      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}

      <div className="space-y-4">
        {complaints.map((c) => (
          <div key={c.id} className="nm-card p-6 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">
                {c.complaintCode} · {c.title} ({c.category})
              </span>
              <StatusBadge status={c.status} />
            </div>
            <p className="text-slate-600">{c.description}</p>
            <p className="text-slate-500">
              Reporter (confidential): {c.reporter.fullName} ({c.reporter.role}) · Subject:{' '}
              {c.subjectType} {c.subjectId || ''}
            </p>
            {c.evidence.length > 0 && (
              <div className="flex gap-2">
                {c.evidence.map((e) => (
                  <a
                    key={e.id}
                    href={`${API_BASE_URL}/files/private/complaint-evidence/${e.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-indigo-600 underline"
                  >
                    {e.originalName}
                  </a>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-2">
              <input
                placeholder="Admin investigation / resolution note..."
                value={notes[c.id] || ''}
                onChange={(e) => setNotes((p) => ({ ...p, [c.id]: e.target.value }))}
                className="nm-input max-w-md"
              />
              {['UNDER_REVIEW', 'ACTION_REQUIRED', 'RESOLVED', 'CLOSED'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => updateStatus(c.id, st)}
                  className="nm-btn-secondary py-1.5 text-xs"
                >
                  {st.replace(/_/g, ' ')}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
