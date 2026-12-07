'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiFetch, setCsrfToken } from '@/lib/api';
import { AuthUser, useAuth } from '@/lib/auth-context';

function RegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { refreshUser } = useAuth();

  const initialRole = params.get('role') === 'OWNER' ? 'OWNER' : 'STUDENT';
  const [role, setRole] = useState<'STUDENT' | 'OWNER'>(initialRole);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ user: AuthUser; csrfToken: string }>(
        '/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            role,
            fullName,
            email,
            phone: phone.trim() || undefined,
            password,
          }),
        },
      );
      setCsrfToken(res.csrfToken);
      await refreshUser();
      router.push(role === 'OWNER' ? '/owner/profile' : '/profile');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="nm-card p-7">
        <h1 className="text-2xl font-bold text-slate-950">Create your account</h1>
        <p className="mt-1 text-sm text-slate-600">
          Join as a Student looking for accommodation or an individual Property Owner.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl bg-stone-100 p-1">
          <button
            type="button"
            onClick={() => setRole('STUDENT')}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              role === 'STUDENT'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600'
            }`}
          >
            Student / Tenant
          </button>
          <button
            type="button"
            onClick={() => setRole('OWNER')}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              role === 'OWNER'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600'
            }`}
          >
            Property Owner
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="reg-name" className="nm-label">
              Full Name
            </label>
            <input
              id="reg-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="nm-input"
            />
          </div>
          <div>
            <label htmlFor="reg-email" className="nm-label">
              Email Address
            </label>
            <input
              id="reg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="nm-input"
            />
          </div>
          <div>
            <label htmlFor="reg-phone" className="nm-label">
              Mobile Number (e.g. +919876543210)
            </label>
            <input
              id="reg-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+919876543210"
              className="nm-input"
            />
          </div>
          <div>
            <label htmlFor="reg-pwd" className="nm-label">
              Password
            </label>
            <input
              id="reg-pwd"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="nm-input"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Minimum 8 characters with uppercase, lowercase, and a number.
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="nm-btn-primary w-full"
          >
            {loading ? 'Creating account...' : `Register as ${role === 'OWNER' ? 'Owner' : 'Student'}`}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-600">
          Already registered?{' '}
          <Link href="/login" className="font-semibold text-indigo-600 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm">Loading...</div>}>
      <RegisterForm />
    </Suspense>
  );
}
