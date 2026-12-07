'use client';

import React from 'react';
import { UserRole } from '@nestmate/shared';

const STYLES: Record<string, string> = {
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  VERIFIED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CONFIRMED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  OWNER_VERIFIED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  AGREED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',

  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  PENDING_REVIEW: 'bg-amber-50 text-amber-800 border-amber-200',
  UNDER_REVIEW: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  INFORMATION_REQUESTED: 'bg-amber-50 text-amber-800 border-amber-200',
  AWAITING_STUDENT_CONFIRMATION: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  RECORDED_UNVERIFIED: 'bg-amber-50 text-amber-800 border-amber-200',
  PARTIAL: 'bg-amber-50 text-amber-800 border-amber-200',
  SCHEDULED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  CHANGES_REQUESTED: 'bg-orange-50 text-orange-800 border-orange-200',
  DUE: 'bg-slate-100 text-slate-700 border-slate-200',
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  UNSUBMITTED: 'bg-slate-100 text-slate-600 border-slate-200',
  COMPLETED: 'bg-slate-100 text-slate-700 border-slate-200',

  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  SUSPENDED: 'bg-rose-50 text-rose-700 border-rose-200',
  OVERDUE: 'bg-rose-50 text-rose-700 border-rose-200',
  DISPUTED: 'bg-rose-50 text-rose-700 border-rose-200',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
  EXPIRED: 'bg-slate-100 text-slate-500 border-slate-200',
  WITHDRAWN: 'bg-slate-100 text-slate-500 border-slate-200',
  ARCHIVED: 'bg-slate-100 text-slate-500 border-slate-200',
};

export function StatusBadge({
  status,
  label,
}: {
  status: string;
  label?: string;
}) {
  const cls =
    STYLES[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  const text = label || status.replace(/_/g, ' ');
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-tight ${cls}`}
    >
      {text}
    </span>
  );
}

export function RolePill({ role }: { role: UserRole | string }) {
  return (
    <span className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white">
      {role}
    </span>
  );
}
