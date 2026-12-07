'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { UserRole } from '@nestmate/shared';
import { API_BASE_URL, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface OwnerDetail {
  email: string;
  phone: string | null;
  fullName: string;
  emailVerifiedAt: string | null;
  phoneVerifiedAt: string | null;
  profile: {
    displayName: string;
    bio: string | null;
    locality: string | null;
    verificationStatus: string;
    allowPhoneDisclosureOnConfirmation: boolean;
  } | null;
  verifications: Array<{
    id: string;
    status: string;
    decisionReason: string | null;
    createdAt: string;
  }>;
  documents: Array<{
    id: string;
    documentType: string;
    originalName: string;
    createdAt: string;
  }>;
}

export default function OwnerProfilePage() {
  const { user, loading: authLoading, refreshUser } = useAuth();
  const [owner, setOwner] = useState<OwnerDetail | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [docType, setDocType] = useState('IDENTITY_PROOF');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    apiFetch<OwnerDetail>('/owners/me')
      .then((d) => {
        setOwner(d);
        setDisplayName(d.profile?.displayName || d.fullName);
        setPhone(d.phone || '');
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (!authLoading && user?.role === UserRole.OWNER) load();
  }, [authLoading, user]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/owners/me', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName,
          phone: phone.trim() || undefined,
        }),
      });
      await refreshUser();
      load();
      setNotice('Owner profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const uploadDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile) return;
    setError(null);
    const fd = new FormData();
    fd.append('file', docFile);
    fd.append('documentType', docType);
    try {
      await apiFetch('/owners/me/verification-documents', {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
      setDocFile(null);
      setNotice('Verification document uploaded securely.');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    }
  };

  const submitVerification = async () => {
    setError(null);
    try {
      await apiFetch('/owners/me/submit-verification', {
        method: 'POST',
        body: JSON.stringify({ note: 'Submitted owner verification package' }),
      });
      setNotice('Verification submitted to Super Admin!');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission blocked');
    }
  };

  if (!authLoading && (!user || user.role !== UserRole.OWNER)) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <Link href="/login" className="nm-btn-primary">Sign in as Owner</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-950">Owner Profile &amp; Verification</h1>
        {owner?.profile && <StatusBadge status={owner.profile.verificationStatus} />}
      </div>

      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
      {error && <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

      <form onSubmit={saveProfile} className="nm-card p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">Contact &amp; Display Details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="nm-label">Owner Display Name</label>
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="nm-input" />
          </div>
          <div>
            <label className="nm-label">Mobile Number</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="nm-input" />
          </div>
        </div>
        <button type="submit" className="nm-btn-primary">Save Details</button>
      </form>

      <div className="nm-card p-6 space-y-4 text-xs">
        <h2 className="text-base font-bold text-slate-900">Step 1: Email &amp; Mobile Verification</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl bg-stone-50 p-4 space-y-2">
            <p className="font-semibold">
              Email ({owner?.email}) — {owner?.emailVerifiedAt ? 'Verified' : 'Pending'}
            </p>
            {!owner?.emailVerifiedAt && (
              <div className="flex gap-2">
                <input
                  value={emailCode}
                  onChange={(e) => setEmailCode(e.target.value)}
                  placeholder="6-digit code"
                  className="nm-input bg-white"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/auth/verify-email', {
                      method: 'POST',
                      body: JSON.stringify({ code: emailCode }),
                    });
                    load();
                  }}
                  className="nm-btn-primary"
                >
                  Verify
                </button>
                <button
                  type="button"
                  onClick={() => apiFetch('/auth/request-email-code', { method: 'POST' })}
                  className="nm-btn-secondary"
                >
                  Send
                </button>
              </div>
            )}
          </div>
          <div className="rounded-xl bg-stone-50 p-4 space-y-2">
            <p className="font-semibold">
              Mobile ({owner?.phone || 'Not set'}) — {owner?.phoneVerifiedAt ? 'Verified' : 'Pending'}
            </p>
            {!owner?.phoneVerifiedAt && (
              <div className="flex gap-2">
                <input
                  value={phoneCode}
                  onChange={(e) => setPhoneCode(e.target.value)}
                  placeholder="6-digit code"
                  className="nm-input bg-white"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/auth/verify-phone', {
                      method: 'POST',
                      body: JSON.stringify({ code: phoneCode }),
                    });
                    load();
                  }}
                  className="nm-btn-primary"
                >
                  Verify
                </button>
                <button
                  type="button"
                  onClick={() => apiFetch('/auth/request-phone-code', { method: 'POST' })}
                  className="nm-btn-secondary"
                >
                  Send
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="nm-card p-6 space-y-4 text-xs">
        <h2 className="text-base font-bold text-slate-900">
          Step 2: Identity &amp; Property Ownership Documents (Private)
        </h2>
        <form onSubmit={uploadDoc} className="flex flex-wrap items-center gap-3">
          <select value={docType} onChange={(e) => setDocType(e.target.value)} className="nm-input w-auto">
            <option value="IDENTITY_PROOF">Government Identity Proof</option>
            <option value="OWNERSHIP_PROOF">Ownership / Property Tax / Society Proof</option>
            <option value="AUTHORIZATION_LETTER">Rental Authorisation Letter</option>
          </select>
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.pdf"
            onChange={(e) => setDocFile(e.target.files?.[0] || null)}
          />
          <button type="submit" className="nm-btn-secondary">Upload Private Document</button>
        </form>

        <ul className="space-y-1">
          {owner?.documents.map((d) => (
            <li key={d.id}>
              <strong>{d.documentType}</strong>:{' '}
              <a
                href={`${API_BASE_URL}/files/private/verification-document/${d.id}`}
                target="_blank"
                rel="noreferrer"
                className="text-indigo-600 underline"
              >
                {d.originalName}
              </a>
            </li>
          ))}
        </ul>

        <button type="button" onClick={submitVerification} className="nm-btn-primary">
          Submit Package for Admin Verification
        </button>

        {owner && owner.verifications.length > 0 && (
          <div className="border-t border-slate-100 pt-3 space-y-1">
            <p className="font-bold text-slate-700">Verification History</p>
            {owner.verifications.map((v) => (
              <p key={v.id}>
                <StatusBadge status={v.status} /> {v.decisionReason || 'Pending review'}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
