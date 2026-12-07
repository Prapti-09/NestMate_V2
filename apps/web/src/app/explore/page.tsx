'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { MUMBAI_LOCALITIES } from '@nestmate/shared';
import { Filter, RotateCcw, Search } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { PropertyCard, PublicPropertySummary } from '@/components/PropertyCard';

interface Amenity {
  id: string;
  code: string;
  label: string;
  category: string;
}

function ExploreContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [q, setQ] = useState(searchParams.get('q') || '');
  const [locality, setLocality] = useState(searchParams.get('locality') || '');
  const [pinCode, setPinCode] = useState(searchParams.get('pinCode') || '');
  const [propertyType, setPropertyType] = useState(
    searchParams.get('propertyType') || '',
  );
  const [occupancy, setOccupancy] = useState(
    searchParams.get('occupancy') || '',
  );
  const [furnishing, setFurnishing] = useState(
    searchParams.get('furnishing') || '',
  );
  const [minRent, setMinRent] = useState(searchParams.get('minRent') || '');
  const [maxRent, setMaxRent] = useState(searchParams.get('maxRent') || '');
  const [moveInDate, setMoveInDate] = useState(
    searchParams.get('moveInDate') || '',
  );
  const [minStayMonths, setMinStayMonths] = useState(
    searchParams.get('minStayMonths') || '',
  );
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>(
    (searchParams.get('amenities') || '').split(',').filter(Boolean),
  );
  const [includeDemo, setIncludeDemo] = useState(
    searchParams.get('includeDemo') === 'true',
  );
  const [sort, setSort] = useState(searchParams.get('sort') || 'newest');

  const [amenitiesList, setAmenitiesList] = useState<Amenity[]>([]);
  const [items, setItems] = useState<PublicPropertySummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (locality) params.set('locality', locality);
    if (pinCode.trim()) params.set('pinCode', pinCode.trim());
    if (propertyType) params.set('propertyType', propertyType);
    if (occupancy) params.set('occupancy', occupancy);
    if (furnishing) params.set('furnishing', furnishing);
    if (minRent) params.set('minRent', minRent);
    if (maxRent) params.set('maxRent', maxRent);
    if (moveInDate) params.set('moveInDate', moveInDate);
    if (minStayMonths) params.set('minStayMonths', minStayMonths);
    if (selectedAmenities.length > 0) {
      params.set('amenities', selectedAmenities.join(','));
    }
    if (includeDemo) params.set('includeDemo', 'true');
    if (sort && sort !== 'newest') params.set('sort', sort);
    return params.toString();
  }, [
    q,
    locality,
    pinCode,
    propertyType,
    occupancy,
    furnishing,
    minRent,
    maxRent,
    moveInDate,
    minStayMonths,
    selectedAmenities,
    includeDemo,
    sort,
  ]);

  const fetchResults = useCallback(async (qs: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        items: PublicPropertySummary[];
        pagination: { total: number };
      }>(`/properties?${qs}`);
      setItems(res.items);
      setTotal(res.pagination.total);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load properties',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    apiFetch<Amenity[]>('/amenities')
      .then(setAmenitiesList)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const qs = buildQueryString();
    router.replace(qs ? `/explore?${qs}` : '/explore', { scroll: false });
    fetchResults(qs);
  }, [buildQueryString, fetchResults, router]);

  const resetFilters = () => {
    setQ('');
    setLocality('');
    setPinCode('');
    setPropertyType('');
    setOccupancy('');
    setFurnishing('');
    setMinRent('');
    setMaxRent('');
    setMoveInDate('');
    setMinStayMonths('');
    setSelectedAmenities([]);
    setIncludeDemo(false);
    setSort('newest');
  };

  const toggleAmenity = (code: string) => {
    setSelectedAmenities((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  };

  const currentQuery = buildQueryString();

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-950">
            Explore Mumbai &amp; MMR Stays
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Filter verified PGs, individual rooms, and complete flats by
            locality, budget, occupancy, and move-in date.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
            <input
              type="checkbox"
              checked={includeDemo}
              onChange={(e) => setIncludeDemo(e.target.checked)}
              className="rounded border-amber-400 text-indigo-600"
            />
            Include Sample Demo Listings
          </label>
          <select
            aria-label="Sort results"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="nm-input w-auto bg-white py-2 text-xs font-semibold"
          >
            <option value="newest">Sort: Newest</option>
            <option value="rent_asc">Sort: Rent Low to High</option>
            <option value="rent_desc">Sort: Rent High to Low</option>
          </select>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Filter sidebar */}
        <aside className="lg:col-span-3">
          <div className="nm-card space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Filter className="h-4 w-4 text-indigo-600" />
                Filters
              </h2>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            </div>

            <div>
              <label htmlFor="f-q" className="nm-label">
                Keyword / Area
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  id="f-q"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Powai, SVKM, 400076..."
                  className="nm-input pl-9"
                />
              </div>
            </div>

            <div>
              <label htmlFor="f-locality" className="nm-label">
                Configured Locality
              </label>
              <select
                id="f-locality"
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                className="nm-input"
              >
                <option value="">All Localities</option>
                {MUMBAI_LOCALITIES.map((loc) => (
                  <option key={loc.slug} value={loc.name}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="f-pin" className="nm-label">
                PIN Code
              </label>
              <input
                id="f-pin"
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value)}
                placeholder="e.g. 400076"
                maxLength={6}
                className="nm-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="f-min" className="nm-label">
                  Min Rent (₹)
                </label>
                <input
                  id="f-min"
                  type="number"
                  value={minRent}
                  onChange={(e) => setMinRent(e.target.value)}
                  placeholder="5000"
                  className="nm-input"
                />
              </div>
              <div>
                <label htmlFor="f-max" className="nm-label">
                  Max Rent (₹)
                </label>
                <input
                  id="f-max"
                  type="number"
                  value={maxRent}
                  onChange={(e) => setMaxRent(e.target.value)}
                  placeholder="60000"
                  className="nm-input"
                />
              </div>
            </div>

            <div>
              <label htmlFor="f-type" className="nm-label">
                Property Type
              </label>
              <select
                id="f-type"
                value={propertyType}
                onChange={(e) => setPropertyType(e.target.value)}
                className="nm-input"
              >
                <option value="">All Types</option>
                <option value="PG">PG</option>
                <option value="PRIVATE_ROOM">Private Room</option>
                <option value="APARTMENT">Complete Apartment</option>
              </select>
            </div>

            <div>
              <label htmlFor="f-occ" className="nm-label">
                Occupancy
              </label>
              <select
                id="f-occ"
                value={occupancy}
                onChange={(e) => setOccupancy(e.target.value)}
                className="nm-input"
              >
                <option value="">Any Occupancy</option>
                <option value="SINGLE">Single</option>
                <option value="DOUBLE">Double</option>
                <option value="SHARED">Shared</option>
                <option value="ENTIRE_UNIT">Entire Unit</option>
              </select>
            </div>

            <div>
              <label htmlFor="f-furn" className="nm-label">
                Furnishing
              </label>
              <select
                id="f-furn"
                value={furnishing}
                onChange={(e) => setFurnishing(e.target.value)}
                className="nm-input"
              >
                <option value="">Any Furnishing</option>
                <option value="FULLY_FURNISHED">Fully Furnished</option>
                <option value="SEMI_FURNISHED">Semi Furnished</option>
                <option value="UNFURNISHED">Unfurnished</option>
              </select>
            </div>

            <div>
              <label htmlFor="f-movein" className="nm-label">
                Move-in Date
              </label>
              <input
                id="f-movein"
                type="date"
                value={moveInDate}
                onChange={(e) => setMoveInDate(e.target.value)}
                className="nm-input"
              />
            </div>

            <div>
              <label htmlFor="f-stay" className="nm-label">
                Preferred Stay (Months)
              </label>
              <input
                id="f-stay"
                type="number"
                min={1}
                value={minStayMonths}
                onChange={(e) => setMinStayMonths(e.target.value)}
                placeholder="e.g. 6"
                className="nm-input"
              />
            </div>

            {amenitiesList.length > 0 && (
              <div>
                <p className="nm-label">Amenities</p>
                <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                  {amenitiesList.map((am) => (
                    <label
                      key={am.id}
                      className="flex cursor-pointer items-center gap-2 text-xs text-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={selectedAmenities.includes(am.code)}
                        onChange={() => toggleAmenity(am.code)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>{am.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Results */}
        <section className="lg:col-span-9">
          <div className="mb-4 flex items-center justify-between text-xs font-medium text-slate-600">
            <span>
              {loading
                ? 'Searching listings...'
                : `${total} matching ${total === 1 ? 'listing' : 'listings'}`}
            </span>
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid gap-6 sm:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white"
                />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="nm-card p-10 text-center">
              <h3 className="text-base font-semibold text-slate-900">
                No listings matched these filters
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Try clearing some filters or enable Sample Demo Listings to
                preview marketplace layouts.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={resetFilters}
                  className="nm-btn-secondary"
                >
                  Clear All Filters
                </button>
                {!includeDemo && (
                  <button
                    type="button"
                    onClick={() => setIncludeDemo(true)}
                    className="nm-btn-primary"
                  >
                    Show Sample Demo Listings
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2">
              {items.map((prop) => (
                <PropertyCard
                  key={prop.id}
                  property={prop}
                  backQueryString={currentQuery}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default function ExplorePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 text-sm text-slate-500">
          Loading property discovery...
        </div>
      }
    >
      <ExploreContent />
    </Suspense>
  );
}
