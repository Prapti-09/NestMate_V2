'use client';

import React, { useEffect, useState } from 'react';
import { UserRole } from '@nestmate/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
  actor: { email: string; role: string } | null;
}

interface SettingRow {
  key: string;
  valueJson: unknown;
  description: string | null;
}

export default function AdminAuditAndSettingsPage() {
  const { user, loading: authLoading } = useAuth();
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [settings, setSettings] = useState<SettingRow[]>([]);
  const [expiryHours, setExpiryHours] = useState('48');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || user?.role !== UserRole.ADMIN) return;
    apiFetch<AuditRow[]>('/admin/audit-logs?limit=50').then(setLogs).catch(() => {});
    apiFetch<SettingRow[]>('/admin/settings')
      .then((rows) => {
        setSettings(rows);
        const found = rows.find((r) => r.key === 'owner_accept_expiry_hours');
        if (found && typeof found.valueJson === 'number') {
          setExpiryHours(String(found.valueJson));
        }
      })
      .catch(() => {});
  }, [authLoading, user]);

  const saveExpiry = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/admin/settings/owner_accept_expiry_hours', {
      method: 'PATCH',
      body: JSON.stringify({ value: Number(expiryHours) }),
    });
    setNotice('Platform setting updated.');
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-8">
      <h1 className="text-2xl font-bold text-slate-950">Audit Logs &amp; Platform Settings</h1>
      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}

      <form onSubmit={saveExpiry} className="nm-card flex flex-wrap items-end gap-4 p-5 text-xs">
        <div>
          <label className="nm-label">Owner Acceptance Expiry Window (Hours)</label>
          <input
            type="number"
            min={1}
            max={336}
            value={expiryHours}
            onChange={(e) => setExpiryHours(e.target.value)}
            className="nm-input w-48"
          />
        </div>
        <button type="submit" className="nm-btn-primary">Save Setting</button>
        <p className="text-slate-500">Configured settings count: {settings.length}</p>
      </form>

      <div className="nm-card overflow-x-auto p-5">
        <h2 className="text-base font-bold text-slate-900">Recent Immutable Audit Trail</h2>
        <table className="mt-3 w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500">
            <tr>
              <th className="py-2 pr-3">Timestamp (UTC)</th>
              <th className="py-2 pr-3">Action</th>
              <th className="py-2 pr-3">Entity</th>
              <th className="py-2">Actor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="py-2 pr-3 text-slate-500">{l.createdAt}</td>
                <td className="py-2 pr-3 font-semibold">{l.action}</td>
                <td className="py-2 pr-3">{l.entityType} ({l.entityId.slice(0, 8)})</td>
                <td className="py-2">{l.actor ? `${l.actor.email} (${l.actor.role})` : 'System'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
