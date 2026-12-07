'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MUMBAI_LOCALITIES } from '@nestmate/shared';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ReceiptIndianRupee,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { PropertyCard, PublicPropertySummary } from '@/components/PropertyCard';

export default function HomePage() {
  const router = useRouter();
  const [locality, setLocality] = useState('');
  const [propertyType, setPropertyType] = useState('');
  const [featured, setFeatured] = useState<PublicPropertySummary[]>([]);
  const [demoPreview, setDemoPreview] = useState<PublicPropertySummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ items: PublicPropertySummary[] }>(
        '/properties?pageSize=6&includeDemo=false',
      ),
      apiFetch<{ items: PublicPropertySummary[] }>(
        '/properties?pageSize=3&demoOnly=true',
      ),
    ])
      .then(([realRes, demoRes]) => {
        if (!active) return;
        setFeatured(realRes.items);
        setDemoPreview(demoRes.items);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (locality) params.set('locality', locality);
    if (propertyType) params.set('propertyType', propertyType);
    router.push(`/explore?${params.toString()}`);
  };

  return (
    <div>
      {/* Hero */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              Mumbai &amp; MMR Student Accommodation
            </span>
            <h1 className="mt-4 text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl">
              Find verified student stays in Mumbai, offered directly by owners.
            </h1>
            <p className="mt-4 text-lg text-slate-600">
              Discover PGs, private rooms, and complete apartments with
              transparent mutual booking confirmation, NestLedger rent &amp;
              deposit tracking, and NestAssist local services.
            </p>
          </div>

          <form
            onSubmit={handleSearch}
            className="mt-8 grid gap-3 rounded-2xl border border-slate-200 bg-stone-50 p-3 shadow-sm sm:grid-cols-12"
          >
            <div className="sm:col-span-5">
              <label htmlFor="hero-locality" className="sr-only">
                Mumbai Locality
              </label>
              <select
                id="hero-locality"
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                className="nm-input bg-white"
              >
                <option value="">All Mumbai &amp; MMR Localities</option>
                {MUMBAI_LOCALITIES.map((loc) => (
                  <option key={loc.slug} value={loc.name}>
                    {loc.name} ({loc.zone})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="hero-type" className="sr-only">
                Accommodation Type
              </label>
              <select
                id="hero-type"
                value={propertyType}
                onChange={(e) => setPropertyType(e.target.value)}
                className="nm-input bg-white"
              >
                <option value="">Any type (PG, Room, Apartment)</option>
                <option value="PG">Paying Guest (PG)</option>
                <option value="PRIVATE_ROOM">Private Room</option>
                <option value="APARTMENT">Complete Apartment</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <button type="submit" className="nm-btn-primary w-full py-2.5">
                <Search className="h-4 w-4" />
                Search Stays
              </button>
            </div>
          </form>

          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              <h2 className="mt-3 text-sm font-semibold text-slate-900">
                Manually Reviewed Listings
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Every live owner listing undergoes identity, ownership proof,
                and admin review before appearing in public search.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <CheckCircle2 className="h-5 w-5 text-indigo-600" />
              <h2 className="mt-3 text-sm font-semibold text-slate-900">
                Mutual Booking Confirmation
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Owner acceptance proposes terms; your explicit agreement locks
                in the room with conflict-free date checks.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <ReceiptIndianRupee className="h-5 w-5 text-slate-800" />
              <h2 className="mt-3 text-sm font-semibold text-slate-900">
                NestLedger &amp; NestAssist
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Track monthly rent dues, deposit adjustments, shared bills, and
                private expenses alongside Mumbai student service directories.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Live Listings */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              Approved Owner Listings
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Real properties reviewed and approved for student rental requests.
            </p>
          </div>
          <Link
            href="/explore"
            className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Explore all
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {loading ? (
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : featured.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <Building2 className="mx-auto h-8 w-8 text-slate-400" />
            <h3 className="mt-3 text-base font-semibold text-slate-900">
              No live owner listings published yet
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Property owners can register, complete verification, and submit
              Mumbai stays for review. Explore sample demo layouts below.
            </p>
            <div className="mt-4 flex justify-center gap-3">
              <Link href="/register?role=OWNER" className="nm-btn-primary">
                List a Property
              </Link>
              <Link
                href="/explore?includeDemo=true"
                className="nm-btn-secondary"
              >
                View Sample Demo Listings
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((prop) => (
              <PropertyCard key={prop.id} property={prop} />
            ))}
          </div>
        )}
      </section>

      {/* Isolated Sample Demo Preview */}
      {demoPreview.length > 0 && (
        <section className="border-t border-slate-200 bg-amber-50/40">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                  <Sparkles className="h-3.5 w-3.5" />
                  Isolated Sample Inventory
                </div>
                <h2 className="mt-2 text-xl font-bold text-slate-900">
                  Sample Listings (Preview Only — Not Available for Real Booking)
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Clearly separated from real owner inventory. Sample listings
                  are excluded from KPIs and real booking workflows.
                </p>
              </div>
              <Link
                href="/explore?includeDemo=true"
                className="nm-btn-secondary shrink-0"
              >
                Browse with Samples
              </Link>
            </div>

            <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {demoPreview.map((prop) => (
                <PropertyCard key={prop.id} property={prop} />
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
