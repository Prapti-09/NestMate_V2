'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatInr, MUMBAI_LOCALITIES, UserRole } from '@nestmate/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface OwnerProperty {
  id: string;
  title: string;
  propertyType: string;
  rentalOfferType: string;
  locality: string;
  pinCode: string;
  status: string;
  lastDecisionReason: string | null;
  rooms: Array<{
    id: string;
    name: string;
    occupancyType: string;
    monthlyRentInr: string;
    securityDepositInr: string;
    status: string;
  }>;
  images: Array<{ id: string; publicUrl: string }>;
}

export default function OwnerPropertiesPage() {
  const { user, loading: authLoading } = useAuth();
  const [properties, setProperties] = useState<OwnerProperty[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // New Property Form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [propertyType, setPropertyType] = useState('PG');
  const [rentalOfferType, setRentalOfferType] = useState('ROOM_WISE');
  const [locality, setLocality] = useState('Powai');
  const [pinCode, setPinCode] = useState('400076');
  const [addressLine, setAddressLine] = useState('');
  const [furnishing, setFurnishing] = useState('FULLY_FURNISHED');
  const [minimumStayMonths, setMinimumStayMonths] = useState(3);
  const [houseRules, setHouseRules] = useState('');

  // Room form per property
  const [roomFormPropId, setRoomFormPropId] = useState('');
  const [roomName, setRoomName] = useState('');
  const [occupancyType, setOccupancyType] = useState('SINGLE');
  const [capacity, setCapacity] = useState(1);
  const [monthlyRentInr, setMonthlyRentInr] = useState('15000');
  const [securityDepositInr, setSecurityDepositInr] = useState('30000');

  const load = () => {
    setLoading(true);
    apiFetch<OwnerProperty[]>('/owner/properties')
      .then(setProperties)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!authLoading && user?.role === UserRole.OWNER) load();
    else if (!authLoading) setLoading(false);
  }, [authLoading, user]);

  const createProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/owner/properties', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          propertyType,
          rentalOfferType,
          locality,
          pinCode,
          addressLine,
          furnishing,
          minimumStayMonths: Number(minimumStayMonths),
          houseRules: houseRules || undefined,
          amenityCodes: ['wifi'],
        }),
      });
      setNotice('Property draft created. Add rentable units and submit for review.');
      setTitle('');
      setDescription('');
      setAddressLine('');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    }
  };

  const addRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomFormPropId) return;
    setError(null);
    try {
      await apiFetch(`/owner/properties/${roomFormPropId}/rooms`, {
        method: 'POST',
        body: JSON.stringify({
          name: roomName,
          isWholePropertyUnit: occupancyType === 'ENTIRE_UNIT',
          occupancyType,
          capacity: Number(capacity),
          monthlyRentInr: Number(monthlyRentInr),
          securityDepositInr: Number(securityDepositInr),
          furnishing,
        }),
      });
      setNotice('Rentable unit added.');
      setRoomFormPropId('');
      setRoomName('');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add unit');
    }
  };

  const uploadImage = async (propertyId: string, file: File) => {
    setError(null);
    const fd = new FormData();
    fd.append('file', file);
    fd.append('isCover', 'true');
    try {
      await apiFetch(`/owner/properties/${propertyId}/images`, {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
      setNotice('Photo uploaded.');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed');
    }
  };

  const submitForReview = async (propertyId: string) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/owner/properties/${propertyId}/submit`, {
        method: 'POST',
        body: JSON.stringify({ note: 'Submitted for admin review' }),
      });
      setNotice('Listing submitted for manual Super Admin review.');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot submit listing');
    }
  };

  const archiveProperty = async (propertyId: string) => {
    setError(null);
    try {
      await apiFetch(`/owner/properties/${propertyId}/archive`, { method: 'POST' });
      setNotice('Property archived.');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot archive');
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
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-950">My Properties &amp; Rooms</h1>
        <p className="mt-1 text-sm text-slate-600">
          Create drafts, add room-wise or whole-property units, upload photos, and submit verified listings for approval.
        </p>
      </div>

      {notice && <div className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
      {error && <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}

      <form onSubmit={createProperty} className="nm-card p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">Create New Property Draft</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="nm-label">Property Title</label>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className="nm-input" />
          </div>
          <div>
            <label className="nm-label">Property Type</label>
            <select value={propertyType} onChange={(e) => setPropertyType(e.target.value)} className="nm-input">
              <option value="PG">PG</option>
              <option value="PRIVATE_ROOM">Private Room</option>
              <option value="APARTMENT">Complete Apartment</option>
            </select>
          </div>
          <div>
            <label className="nm-label">Offer Structure</label>
            <select value={rentalOfferType} onChange={(e) => setRentalOfferType(e.target.value)} className="nm-input">
              <option value="ROOM_WISE">Room-wise Units</option>
              <option value="WHOLE_PROPERTY">Whole Property Rental</option>
            </select>
          </div>
          <div>
            <label className="nm-label">Locality</label>
            <select
              value={locality}
              onChange={(e) => {
                setLocality(e.target.value);
                const loc = MUMBAI_LOCALITIES.find((l) => l.name === e.target.value);
                if (loc?.pinCodes[0]) setPinCode(loc.pinCodes[0]);
              }}
              className="nm-input"
            >
              {MUMBAI_LOCALITIES.map((l) => (
                <option key={l.slug} value={l.name}>{l.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="nm-label">PIN Code</label>
            <input required value={pinCode} onChange={(e) => setPinCode(e.target.value)} className="nm-input" />
          </div>
          <div>
            <label className="nm-label">Furnishing</label>
            <select value={furnishing} onChange={(e) => setFurnishing(e.target.value)} className="nm-input">
              <option value="FULLY_FURNISHED">Fully Furnished</option>
              <option value="SEMI_FURNISHED">Semi Furnished</option>
              <option value="UNFURNISHED">Unfurnished</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="nm-label">Full Street Address (Private until booking confirmation)</label>
            <input required value={addressLine} onChange={(e) => setAddressLine(e.target.value)} className="nm-input" />
          </div>
          <div>
            <label className="nm-label">Minimum Stay (Months)</label>
            <input
              type="number"
              min={1}
              value={minimumStayMonths}
              onChange={(e) => setMinimumStayMonths(Number(e.target.value))}
              className="nm-input"
            />
          </div>
        </div>

        <div>
          <label className="nm-label">Description (min 20 chars)</label>
          <textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="nm-input" />
        </div>
        <div>
          <label className="nm-label">House Rules</label>
          <input value={houseRules} onChange={(e) => setHouseRules(e.target.value)} className="nm-input" />
        </div>
        <button type="submit" className="nm-btn-primary">Create Property Draft</button>
      </form>

      {loading ? (
        <div className="text-sm text-slate-500">Loading your properties...</div>
      ) : (
        <div className="space-y-5">
          {properties.map((p) => (
            <div key={p.id} className="nm-card p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={p.status} />
                    <span className="text-xs text-slate-500">
                      {p.locality} · {p.pinCode} · {p.propertyType}
                    </span>
                  </div>
                  <h3 className="mt-2 text-lg font-bold text-slate-900">{p.title}</h3>
                  {p.lastDecisionReason && (
                    <p className="mt-1 rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
                      Admin review note: {p.lastDecisionReason}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setRoomFormPropId(p.id)}
                    className="nm-btn-secondary py-1.5 text-xs"
                  >
                    + Add Room/Unit
                  </button>
                  {['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'].includes(p.status) && (
                    <button
                      type="button"
                      onClick={() => submitForReview(p.id)}
                      className="nm-btn-primary py-1.5 text-xs"
                    >
                      Submit for Review
                    </button>
                  )}
                  {p.status !== 'ARCHIVED' && (
                    <button
                      type="button"
                      onClick={() => archiveProperty(p.id)}
                      className="nm-btn-secondary py-1.5 text-xs text-rose-600"
                    >
                      Archive
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span>Photos ({p.images.length}):</span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadImage(p.id, f);
                  }}
                />
              </div>

              {p.rooms.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                  {p.rooms.map((r) => (
                    <div key={r.id} className="rounded-xl border border-slate-200 bg-stone-50 p-3">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{r.name}</span>
                        <StatusBadge status={r.status} />
                      </div>
                      <p className="mt-1 text-slate-600">
                        {r.occupancyType} · {formatInr(r.monthlyRentInr)}/mo · Deposit {formatInr(r.securityDepositInr)}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {roomFormPropId === p.id && (
                <form onSubmit={addRoom} className="grid gap-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 sm:grid-cols-5">
                  <input
                    required
                    placeholder="Room name (e.g. Room 101)"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    className="nm-input bg-white"
                  />
                  <select
                    value={occupancyType}
                    onChange={(e) => setOccupancyType(e.target.value)}
                    className="nm-input bg-white"
                  >
                    <option value="SINGLE">Single</option>
                    <option value="DOUBLE">Double</option>
                    <option value="SHARED">Shared</option>
                    <option value="ENTIRE_UNIT">Entire Unit</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={capacity}
                    onChange={(e) => setCapacity(Number(e.target.value))}
                    placeholder="Capacity"
                    className="nm-input bg-white"
                  />
                  <input
                    type="number"
                    required
                    value={monthlyRentInr}
                    onChange={(e) => setMonthlyRentInr(e.target.value)}
                    placeholder="Rent (₹)"
                    className="nm-input bg-white"
                  />
                  <input
                    type="number"
                    required
                    value={securityDepositInr}
                    onChange={(e) => setSecurityDepositInr(e.target.value)}
                    placeholder="Deposit (₹)"
                    className="nm-input bg-white"
                  />
                  <div className="sm:col-span-5 flex gap-2">
                    <button type="submit" className="nm-btn-primary py-1.5 text-xs">Save Unit</button>
                    <button type="button" onClick={() => setRoomFormPropId('')} className="nm-btn-secondary py-1.5 text-xs">Cancel</button>
                  </div>
                </form>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
