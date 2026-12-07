'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { MUMBAI_LOCALITIES } from '@nestmate/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

export default function StudentProfilePage() {
  const { user, loading: authLoading, refreshUser } = useAuth();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [courseYear, setCourseYear] = useState('');
  const [budgetMaxInr, setBudgetMaxInr] = useState('');
  const [preferredLocalities, setPreferredLocalities] = useState<string[]>([]);
  const [bio, setBio] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName || '');
    setPhone(user.phone || '');
    setCollegeName(user.studentProfile?.collegeName || '');
    setCourseYear(user.studentProfile?.courseYear || '');
    setBudgetMaxInr(user.studentProfile?.budgetMaxInr || '');
    setPreferredLocalities(user.studentProfile?.preferredLocalitiesJson || []);
    setBio(user.studentProfile?.bio || '');
  }, [user]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/students/me', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          phone: phone.trim() || undefined,
          collegeName: collegeName.trim() || undefined,
          courseYear: courseYear.trim() || undefined,
          budgetMaxInr: budgetMaxInr ? Number(budgetMaxInr) : undefined,
          preferredLocalities,
          bio: bio.trim() || undefined,
        }),
      });
      await refreshUser();
      setNotice('Student profile saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    }
  };

  const requestEmailCode = async () => {
    await apiFetch('/auth/request-email-code', { method: 'POST' });
    setNotice('Email verification code dispatched.');
  };

  const verifyEmail = async () => {
    setError(null);
    try {
      await apiFetch('/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ code: emailCode }),
      });
      await refreshUser();
      setNotice('Email verified!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid code');
    }
  };

  const requestPhoneCode = async () => {
    setError(null);
    try {
      await apiFetch('/auth/request-phone-code', { method: 'POST' });
      setNotice('Mobile verification code generated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send code');
    }
  };

  const verifyPhone = async () => {
    setError(null);
    try {
      await apiFetch('/auth/verify-phone', {
        method: 'POST',
        body: JSON.stringify({ code: phoneCode }),
      });
      await refreshUser();
      setNotice('Mobile number verified!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid code');
    }
  };

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <Link href="/login" className="nm-btn-primary">Sign in</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <h1 className="text-2xl font-bold text-slate-950">Student Profile &amp; Verification</h1>

      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
      {error && <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

      <div className="nm-card p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">Contact Verification</h2>
        <div className="grid gap-4 sm:grid-cols-2 text-xs">
          <div className="rounded-xl bg-stone-50 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Email: {user?.email}</span>
              <StatusBadge
                status={user?.emailVerifiedAt ? 'VERIFIED' : 'PENDING'}
                label={user?.emailVerifiedAt ? 'Verified' : 'Unverified'}
              />
            </div>
            {!user?.emailVerifiedAt && (
              <div className="flex gap-2">
                <input
                  value={emailCode}
                  onChange={(e) => setEmailCode(e.target.value)}
                  placeholder="6-digit code"
                  className="nm-input bg-white"
                />
                <button type="button" onClick={verifyEmail} className="nm-btn-primary">
                  Verify
                </button>
                <button type="button" onClick={requestEmailCode} className="nm-btn-secondary">
                  Send
                </button>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-stone-50 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Mobile: {user?.phone || 'Not set'}</span>
              <StatusBadge
                status={user?.phoneVerifiedAt ? 'VERIFIED' : 'PENDING'}
                label={user?.phoneVerifiedAt ? 'Verified' : 'Unverified'}
              />
            </div>
            {!user?.phoneVerifiedAt && (
              <div className="flex gap-2">
                <input
                  value={phoneCode}
                  onChange={(e) => setPhoneCode(e.target.value)}
                  placeholder="6-digit code"
                  className="nm-input bg-white"
                />
                <button type="button" onClick={verifyPhone} className="nm-btn-primary">
                  Verify
                </button>
                <button type="button" onClick={requestPhoneCode} className="nm-btn-secondary">
                  Send
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <form onSubmit={saveProfile} className="nm-card p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">Academic &amp; Stay Preferences</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="nm-label">Full Name</label>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="nm-input" />
          </div>
          <div>
            <label className="nm-label">Mobile Number</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="nm-input" />
          </div>
          <div>
            <label className="nm-label">College / Institute</label>
            <input value={collegeName} onChange={(e) => setCollegeName(e.target.value)} className="nm-input" />
          </div>
          <div>
            <label className="nm-label">Course &amp; Year</label>
            <input value={courseYear} onChange={(e) => setCourseYear(e.target.value)} className="nm-input" />
          </div>
          <div>
            <label className="nm-label">Max Monthly Budget (₹)</label>
            <input
              type="number"
              value={budgetMaxInr}
              onChange={(e) => setBudgetMaxInr(e.target.value)}
              className="nm-input"
            />
          </div>
          <div>
            <label className="nm-label">Preferred Locality</label>
            <select
              value={preferredLocalities[0] || ''}
              onChange={(e) =>
                setPreferredLocalities(e.target.value ? [e.target.value] : [])
              }
              className="nm-input"
            >
              <option value="">Select primary preference</option>
              {MUMBAI_LOCALITIES.map((loc) => (
                <option key={loc.slug} value={loc.name}>
                  {loc.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="nm-label">About You</label>
          <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} className="nm-input" />
        </div>
        <button type="submit" className="nm-btn-primary">
          Save Student Profile
        </button>
      </form>
    </div>
  );
}
