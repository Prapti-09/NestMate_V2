'use client';

import React from 'react';
import Link from 'next/link';
import { formatInr } from '@nestmate/shared';
import { CheckCircle2, MapPin, ShieldAlert } from 'lucide-react';
import { StatusBadge } from './StatusBadge';

export interface PublicPropertySummary {
  id: string;
  title: string;
  slug: string;
  propertyType: string;
  rentalOfferType: string;
  locality: string;
  pinCode: string;
  furnishing: string;
  minimumStayMonths: number;
  status: string;
  isDemo: boolean;
  demoLabel: string | null;
  minRentInr: number;
  maxRentInr: number;
  availableRoomsCount: number;
  totalRoomsCount: number;
  occupancyTypes: string[];
  coverImageUrl: string | null;
  amenities: Array<{ id: string; code: string; label: string }>;
  ownerSummary: {
    displayName: string;
    verificationStatus: string;
    verificationSummary: string;
  };
  ratingSummary: { avgRating: number | null; count: number };
}

export function PropertyCard({
  property,
  backQueryString,
}: {
  property: PublicPropertySummary;
  backQueryString?: string;
}) {
  const detailHref = backQueryString
    ? `/properties/${property.id}?from=${encodeURIComponent(backQueryString)}`
    : `/properties/${property.id}`;

  return (
    <Link
      href={detailHref}
      className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md"
    >
      <div className="relative aspect-[16/10] w-full bg-slate-100">
        {property.coverImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={property.coverImageUrl}
            alt={property.title}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs font-medium text-slate-400">
            No property photo uploaded
          </div>
        )}

        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          <span className="rounded-full bg-slate-900/85 px-2.5 py-0.5 text-xs font-semibold text-white">
            {property.propertyType.replace('_', ' ')}
          </span>
          {property.isDemo ? (
            <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-bold text-slate-950">
              Sample Listing — Not Bookable
            </span>
          ) : property.ownerSummary.verificationStatus === 'VERIFIED' ? (
            <span
              title={property.ownerSummary.verificationSummary}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-semibold text-white"
            >
              <CheckCircle2 className="h-3 w-3" />
              Verified Owner
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <div className="flex items-start justify-between gap-2">
            <h3 className="line-clamp-1 text-base font-semibold text-slate-900 group-hover:text-indigo-700">
              {property.title}
            </h3>
          </div>

          <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span>
              {property.locality}, Mumbai · {property.pinCode}
            </span>
          </p>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <StatusBadge status={property.furnishing} />
            {property.occupancyTypes.slice(0, 2).map((occ) => (
              <span
                key={occ}
                className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
              >
                {occ.replace('_', ' ')}
              </span>
            ))}
          </div>

          {property.amenities.length > 0 && (
            <p className="mt-2.5 line-clamp-1 text-xs text-slate-500">
              {property.amenities
                .slice(0, 3)
                .map((a) => a.label)
                .join(' · ')}
            </p>
          )}
        </div>

        <div className="mt-4 flex items-end justify-between border-t border-slate-100 pt-3">
          <div>
            <p className="text-base font-bold text-slate-900">
              {formatInr(property.minRentInr)}
              {property.maxRentInr > property.minRentInr
                ? ` – ${formatInr(property.maxRentInr)}`
                : ''}
              <span className="text-xs font-normal text-slate-500"> / mo</span>
            </p>
          </div>
          <span className="text-xs font-semibold text-indigo-700">
            {property.availableRoomsCount} of {property.totalRoomsCount} units open
          </span>
        </div>

        {property.isDemo && (
          <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            <span>{property.demoLabel}</span>
          </div>
        )}
      </div>
    </Link>
  );
}
