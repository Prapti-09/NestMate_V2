'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';

function ResetForm() {
  const params = useSearchParams();
  const [token, setToken] = useState(params.get('token') || '');
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="nm-card p-7">
        <h1 className="text-xl font-bold text-slate-950">Set a new password</h1>
        {done ? (
          <div className="mt-4 space-y-4">
            <p className="rounded-xl bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
              Password updated and existing sessions signed out.
            </p>
            <Link href="/login" className="nm-btn-primary w-full">
              Sign in with new password
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="rp-token" className="nm-label">
                Reset Token
              </label>
              <input
                id="rp-token"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="nm-input"
              />
            </div>
            <div>
              <label htmlFor="rp-pwd" className="nm-label">
                New Password
              </label>
              <input
                id="rp-pwd"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="nm-input"
              />
            </div>
            {error && (
              <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
                {error}
              </div>
            )}
            <button type="submit" disabled={loading} className="nm-btn-primary w-full">
              {loading ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm">Loading...</div>}>
      <ResetForm />
    </Suspense>
  );
}
