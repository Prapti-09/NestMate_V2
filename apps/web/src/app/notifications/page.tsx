'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  actionUrl: string | null;
  isMandatory: boolean;
  readAt: string | null;
  createdAt: string;
}

interface Prefs {
  emailRentalUpdates: boolean;
  emailMessages: boolean;
  emailRentReminders: boolean;
  inAppMarketingTips: boolean;
}

export default function NotificationsPage() {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const load = () => {
    apiFetch<{
      items: NotificationItem[];
      unreadCount: number;
      preferences: Prefs | null;
    }>('/notifications')
      .then((res) => {
        setItems(res.items);
        setUnreadCount(res.unreadCount);
        setPrefs(res.preferences);
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (!authLoading && user) load();
  }, [authLoading, user]);

  const markRead = async (id: string) => {
    await apiFetch(`/notifications/${id}/read`, { method: 'POST' });
    load();
  };

  const markAllRead = async () => {
    await apiFetch('/notifications/read-all', { method: 'POST' });
    load();
  };

  const togglePref = async (key: keyof Prefs, val: boolean) => {
    const updated = await apiFetch<Prefs>('/notifications/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ [key]: val }),
    });
    setPrefs(updated);
  };

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <Link href="/login" className="nm-btn-primary">Sign in to view notifications</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            Notifications ({unreadCount} unread)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Event-driven updates for requests, bookings, rent dues, and moderation decisions.
          </p>
        </div>
        {unreadCount > 0 && (
          <button type="button" onClick={markAllRead} className="nm-btn-secondary">
            Mark All Read
          </button>
        )}
      </div>

      {prefs && (
        <div className="nm-card p-5">
          <h2 className="text-sm font-bold text-slate-900">
            Email &amp; In-App Preferences
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Mandatory security and account-status notices remain enabled regardless of preferences.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3 text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={prefs.emailRentalUpdates}
                onChange={(e) => togglePref('emailRentalUpdates', e.target.checked)}
              />
              <span>Email: Rental request &amp; booking updates</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={prefs.emailMessages}
                onChange={(e) => togglePref('emailMessages', e.target.checked)}
              />
              <span>Email: New messages</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={prefs.emailRentReminders}
                onChange={(e) => togglePref('emailRentReminders', e.target.checked)}
              />
              <span>Email: Rent due &amp; payment updates</span>
            </label>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {items.length === 0 ? (
          <div className="nm-card p-8 text-center text-sm text-slate-500">
            No notifications yet.
          </div>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className={`nm-card flex flex-wrap items-center justify-between gap-3 p-4 ${
                !n.readAt ? 'border-indigo-300 bg-indigo-50/30' : ''
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">{n.title}</span>
                  {n.isMandatory && (
                    <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      MANDATORY
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-600">{n.body}</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {new Date(n.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                {n.actionUrl && (
                  <Link href={n.actionUrl} className="font-semibold text-indigo-600 hover:underline">
                    Open
                  </Link>
                )}
                {!n.readAt && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="nm-btn-secondary py-1 text-xs"
                  >
                    Mark read
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
