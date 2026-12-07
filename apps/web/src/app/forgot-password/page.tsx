'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset email');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="nm-card p-7">
        <h1 className="text-xl font-bold text-slate-950">Reset your password</h1>
        <p className="mt-1 text-sm text-slate-600">
          Enter your registered email address to receive a password reset token.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="fp-email" className="nm-label">
              Email Address
            </label>
            <input
              id="fp-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="nm-input"
            />
          </div>
          {message && (
            <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">
              {message}
            </div>
          )}
          {error && (
            <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
              {error}
            </div>
          )}
          <button type="submit" disabled={loading} className="nm-btn-primary w-full">
            {loading ? 'Sending...' : 'Send Reset Instructions'}
          </button>
        </form>

        <div className="mt-4 flex justify-between text-xs text-slate-600">
          <Link href="/reset-password" className="font-semibold text-indigo-600 hover:underline">
            Have a token?
          </Link>
          <Link href="/login" className="font-semibold text-indigo-600 hover:underline">
            Back to Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
