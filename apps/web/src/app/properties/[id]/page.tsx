'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { formatInr, UserRole } from '@nestmate/shared';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Flag,
  Heart,
  MapPin,
  MessageSquare,
  ShieldAlert,
  Star,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StatusBadge } from '@/components/StatusBadge';

interface PropertyDetail {
  id: string;
  title: string;
  description: string;
  propertyType: string;
  rentalOfferType: string;
  locality: string;
  pinCode: string;
  disclosedAddress: string;
  isLocationApprox: boolean;
  furnishing: string;
  minimumStayMonths: number;
  houseRules: string | null;
  status: string;
  isDemo: boolean;
  demoLabel: string | null;
  images: Array<{ id: string; publicUrl: string; caption: string | null }>;
  amenities: Array<{ id: string; code: string; label: string }>;
  rooms: Array<{
    id: string;
    name: string;
    isWholePropertyUnit: boolean;
    occupancyType: string;
    capacity: number;
    monthlyRentInr: number;
    securityDepositInr: number;
    furnishing: string;
    status: string;
    description: string | null;
    reservedRanges: Array<{ startDate: string; endDate: string; type: string }>;
  }>;
  ownerSummary: {
    id: string;
    displayName: string;
    bio: string | null;
    verificationStatus: string;
    verificationExplanation: string;
  };
  reviews: Array<{
    id: string;
    rating: number;
    title: string;
    comment: string;
    authorName: string;
    createdAt: string;
  }>;
}

function PropertyDetailContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();

  const [property, setProperty] = useState<PropertyDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [moveInDate, setMoveInDate] = useState('');
  const [moveOutDate, setMoveOutDate] = useState('');
  const [expectedMonths, setExpectedMonths] = useState(6);
  const [studentMessage, setStudentMessage] = useState('');
  const [budgetMonthlyInr, setBudgetMonthlyInr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [saved, setSaved] = useState(false);

  const fromQuery = searchParams.get('from');
  const backHref = fromQuery ? `/explore?${fromQuery}` : '/explore';

  useEffect(() => {
    setLoading(true);
    apiFetch<PropertyDetail>(`/properties/${params.id}`)
      .then((data) => {
        setProperty(data);
        if (data.rooms[0]) setSelectedRoomId(data.rooms[0].id);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Property not found'),
      )
      .finally(() => setLoading(false));
  }, [params.id]);

  useEffect(() => {
    if (user?.role === UserRole.STUDENT && property) {
      apiFetch<Array<{ propertyId: string }>>('/saved-properties')
        .then((rows) => {
          setSaved(rows.some((r) => r.propertyId === property.id));
        })
        .catch(() => {});
    }
  }, [user, property]);

  const toggleSave = async () => {
    if (!property) return;
    if (!user) {
      router.push('/login');
      return;
    }
    if (saved) {
      await apiFetch(`/saved-properties/${property.id}`, { method: 'DELETE' });
      setSaved(false);
    } else {
      await apiFetch('/saved-properties', {
        method: 'POST',
        body: JSON.stringify({ propertyId: property.id }),
      });
      setSaved(true);
    }
  };

  const handleStartChat = async () => {
    if (!property) return;
    if (!user) {
      router.push('/login');
      return;
    }
    try {
      await apiFetch('/conversations', {
        method: 'POST',
        body: JSON.stringify({ propertyId: property.id }),
      });
      router.push('/messages');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to start chat',
      });
    }
  };

  const handleRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      router.push('/login');
      return;
    }
    if (!selectedRoomId) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch(`/rooms/${selectedRoomId}/requests`, {
        method: 'POST',
        body: JSON.stringify({
          moveInDate,
          moveOutDate,
          expectedMonths: Number(expectedMonths),
          studentMessage: studentMessage.trim() || undefined,
          budgetMonthlyInr: budgetMonthlyInr
            ? Number(budgetMonthlyInr)
            : undefined,
        }),
      });
      setFeedback({
        type: 'success',
        text: 'Rental request submitted! Track status and proposed terms in My Requests.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not submit request',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-sm text-slate-500">
        Loading property details...
      </div>
    );
  }

  if (error || !property) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="nm-card p-8 text-center">
          <p className="text-base font-semibold text-slate-900">
            {error || 'Property unavailable'}
          </p>
          <Link href={backHref} className="mt-4 nm-btn-secondary">
            Back to Explore
          </Link>
        </div>
      </div>
    );
  }

  const selectedRoom =
    property.rooms.find((r) => r.id === selectedRoomId) || property.rooms[0];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-4 flex items-center justify-between">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Explore
        </Link>
        <div className="flex items-center gap-2">
          {user?.role === UserRole.STUDENT && (
            <button
              type="button"
              onClick={toggleSave}
              className="nm-btn-secondary py-2"
            >
              <Heart
                className={`h-4 w-4 ${saved ? 'fill-rose-500 text-rose-500' : ''}`}
              />
              {saved ? 'Saved' : 'Save'}
            </button>
          )}
          <Link
            href={`/complaints?subjectType=PROPERTY&subjectId=${property.id}`}
            className="nm-btn-secondary py-2 text-xs"
          >
            <Flag className="h-3.5 w-3.5" />
            Report Listing
          </Link>
        </div>
      </div>

      {property.isDemo && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-bold">{property.demoLabel}</p>
            <p className="mt-0.5 text-xs">
              This is an illustrative sample listing with approximate locality
              coordinates. Real rental requests, bookings, and owner messaging
              are disabled.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Main content */}
        <div className="space-y-6 lg:col-span-8">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {property.images.length > 0 ? (
              <div className="grid gap-2 p-2 sm:grid-cols-2">
                {property.images.map((img, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={img.id}
                    src={img.publicUrl}
                    alt={img.caption || `${property.title} photo ${i + 1}`}
                    className={`w-full rounded-xl object-cover ${
                      i === 0 ? 'sm:col-span-2 max-h-96' : 'h-48'
                    }`}
                  />
                ))}
              </div>
            ) : (
              <div className="flex h-64 items-center justify-center bg-slate-100 text-sm text-slate-500">
                No photos uploaded
              </div>
            )}
          </div>

          <div className="nm-card p-6">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={property.status} />
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                {property.propertyType.replace('_', ' ')}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                {property.rentalOfferType === 'WHOLE_PROPERTY'
                  ? 'Whole Property Rental'
                  : 'Room-wise Rental'}
              </span>
            </div>

            <h1 className="mt-3 text-2xl font-bold text-slate-950 sm:text-3xl">
              {property.title}
            </h1>
            <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-600">
              <MapPin className="h-4 w-4 text-indigo-600" />
              <span>{property.disclosedAddress}</span>
              {property.isLocationApprox && (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                  Approximate locality marker
                </span>
              )}
            </p>

            <div className="mt-5 border-t border-slate-100 pt-5">
              <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
                Description
              </h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {property.description}
              </p>
            </div>

            <div className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
              <div>
                <p className="text-xs font-semibold text-slate-500">Furnishing</p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900">
                  {property.furnishing.replace('_', ' ')}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500">Minimum Stay</p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900">
                  {property.minimumStayMonths}{' '}
                  {property.minimumStayMonths === 1 ? 'month' : 'months'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500">PIN Code</p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900">
                  {property.pinCode}
                </p>
              </div>
            </div>

            {property.amenities.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-5">
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
                  Facilities &amp; Amenities
                </h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  {property.amenities.map((a) => (
                    <span
                      key={a.id}
                      className="rounded-xl border border-slate-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-slate-800"
                    >
                      {a.label}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {property.houseRules && (
              <div className="mt-5 border-t border-slate-100 pt-5">
                <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
                  House Rules
                </h2>
                <p className="mt-2 whitespace-pre-line text-sm text-slate-700">
                  {property.houseRules}
                </p>
              </div>
            )}
          </div>

          {/* Room-level availability */}
          <div className="nm-card p-6">
            <h2 className="text-lg font-bold text-slate-900">
              Rentable Units &amp; Room Availability
            </h2>
            <div className="mt-4 space-y-3">
              {property.rooms.map((room) => (
                <div
                  key={room.id}
                  className={`rounded-xl border p-4 transition ${
                    selectedRoom?.id === room.id
                      ? 'border-indigo-500 bg-indigo-50/40'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        {room.name}
                      </h3>
                      <p className="text-xs text-slate-600">
                        {room.occupancyType.replace('_', ' ')} · Capacity{' '}
                        {room.capacity} · {room.furnishing.replace('_', ' ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={room.status} />
                      <div className="text-right">
                        <p className="text-base font-bold text-slate-900">
                          {formatInr(room.monthlyRentInr)}/mo
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Deposit: {formatInr(room.securityDepositInr)}
                        </p>
                      </div>
                    </div>
                  </div>
                  {room.reservedRanges.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-600">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <CalendarDays className="h-3.5 w-3.5" />
                        Unavailable intervals:
                      </span>
                      {room.reservedRanges.map((rng, idx) => (
                        <span
                          key={idx}
                          className="rounded bg-slate-100 px-2 py-0.5"
                        >
                          {rng.startDate} to {rng.endDate} ({rng.type})
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => setSelectedRoomId(room.id)}
                      className="text-xs font-semibold text-indigo-700 hover:underline"
                    >
                      {selectedRoom?.id === room.id
                        ? 'Selected for request'
                        : 'Select this unit'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Owner & Reviews */}
          <div className="nm-card p-6">
            <h2 className="text-lg font-bold text-slate-900">Owner Profile</h2>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-base font-semibold text-slate-900">
                  {property.ownerSummary.displayName}
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge
                    status={property.ownerSummary.verificationStatus}
                  />
                </div>
              </div>
              {!property.isDemo && (
                <button
                  type="button"
                  onClick={handleStartChat}
                  className="nm-btn-secondary"
                >
                  <MessageSquare className="h-4 w-4" />
                  Message Owner
                </button>
              )}
            </div>
            <p className="mt-3 rounded-xl bg-stone-50 p-3 text-xs text-slate-600">
              <CheckCircle2 className="mr-1.5 inline h-3.5 w-3.5 text-emerald-600" />
              {property.ownerSummary.verificationExplanation}
            </p>
          </div>

          <div className="nm-card p-6">
            <h2 className="text-lg font-bold text-slate-900">
              Verified Tenancy Reviews ({property.reviews.length})
            </h2>
            {property.reviews.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                No completed-tenancy reviews yet.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {property.reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="rounded-xl border border-slate-100 bg-stone-50 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold text-slate-900">
                        {rev.title}
                      </p>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600">
                        <Star className="h-3.5 w-3.5 fill-amber-500" />
                        {rev.rating}/5
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-700">{rev.comment}</p>
                    <p className="mt-2 text-xs text-slate-500">
                      By {rev.authorName} ·{' '}
                      {new Date(rev.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Rental Request Form */}
        <aside className="lg:col-span-4">
          <div className="nm-card sticky top-24 p-6">
            <h2 className="text-lg font-bold text-slate-900">
              Submit Rental Request
            </h2>
            {selectedRoom && (
              <div className="mt-3 rounded-xl bg-stone-50 p-3 text-xs">
                <p className="font-semibold text-slate-900">
                  Unit: {selectedRoom.name}
                </p>
                <p className="mt-1 text-slate-600">
                  Rent: {formatInr(selectedRoom.monthlyRentInr)}/mo · Security
                  Deposit: {formatInr(selectedRoom.securityDepositInr)}
                </p>
                <p className="mt-1 text-slate-500">
                  Submitting a request does not charge or book immediately;
                  mutual agreement on terms is required.
                </p>
              </div>
            )}

            {property.isDemo ? (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs font-medium text-amber-900">
                Booking and rental requests are disabled on sample demo
                listings.
              </div>
            ) : user && user.role !== UserRole.STUDENT ? (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                Signed in as {user.role}. Only Student accounts can submit
                rental requests.
              </div>
            ) : (
              <form onSubmit={handleRequestSubmit} className="mt-4 space-y-3">
                <div>
                  <label htmlFor="req-room" className="nm-label">
                    Selected Unit
                  </label>
                  <select
                    id="req-room"
                    value={selectedRoomId}
                    onChange={(e) => setSelectedRoomId(e.target.value)}
                    className="nm-input"
                    required
                  >
                    {property.rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({formatInr(r.monthlyRentInr)}/mo)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="req-in" className="nm-label">
                      Move-in Date
                    </label>
                    <input
                      id="req-in"
                      type="date"
                      value={moveInDate}
                      onChange={(e) => setMoveInDate(e.target.value)}
                      className="nm-input"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="req-out" className="nm-label">
                      Move-out Date
                    </label>
                    <input
                      id="req-out"
                      type="date"
                      value={moveOutDate}
                      onChange={(e) => setMoveOutDate(e.target.value)}
                      className="nm-input"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="req-months" className="nm-label">
                      Duration (Months)
                    </label>
                    <input
                      id="req-months"
                      type="number"
                      min={1}
                      max={60}
                      value={expectedMonths}
                      onChange={(e) =>
                        setExpectedMonths(Number(e.target.value))
                      }
                      className="nm-input"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="req-budget" className="nm-label">
                      Monthly Budget (₹)
                    </label>
                    <input
                      id="req-budget"
                      type="number"
                      value={budgetMonthlyInr}
                      onChange={(e) => setBudgetMonthlyInr(e.target.value)}
                      placeholder="Optional"
                      className="nm-input"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="req-msg" className="nm-label">
                    Note to Owner
                  </label>
                  <textarea
                    id="req-msg"
                    rows={3}
                    value={studentMessage}
                    onChange={(e) => setStudentMessage(e.target.value)}
                    placeholder="Share your college/course, move-in flexibility, or questions..."
                    className="nm-input"
                  />
                </div>

                {feedback && (
                  <div
                    className={`rounded-xl p-3 text-xs font-medium ${
                      feedback.type === 'success'
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {feedback.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="nm-btn-primary w-full"
                >
                  {submitting
                    ? 'Submitting...'
                    : user
                      ? 'Submit Rental Request'
                      : 'Sign in to Request'}
                </button>
              </form>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function PropertyDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-12 text-sm text-slate-500">
          Loading property details...
        </div>
      }
    >
      <PropertyDetailContent />
    </Suspense>
  );
}
