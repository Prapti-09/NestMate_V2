'use client';

import React, { useEffect, useState } from 'react';
import { MUMBAI_LOCALITIES } from '@nestmate/shared';
import { ExternalLink, Info } from 'lucide-react';
import { apiFetch } from '@/lib/api';

interface ServiceCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
}

interface ServiceListing {
  id: string;
  title: string;
  description: string;
  priceSummary: string | null;
  serviceAreasJson: string[];
  category: ServiceCategory;
  provider: { id: string; name: string; websiteUrl: string | null };
  links: Array<{ id: string; label: string; externalUrl: string; outboundClicks: number }>;
}

export default function NestAssistPage() {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [listings, setListings] = useState<ServiceListing[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedArea, setSelectedArea] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<ServiceCategory[]>('/services/categories')
      .then(setCategories)
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (selectedCategory) params.set('category', selectedCategory);
    if (selectedArea) params.set('area', selectedArea);
    apiFetch<ServiceListing[]>(`/services?${params.toString()}`)
      .then(setListings)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [selectedCategory, selectedArea]);

  const handleOutboundClick = async (linkId: string, fallbackUrl: string) => {
    try {
      const res = await apiFetch<{ externalUrl: string }>(
        `/services/links/${linkId}/click`,
        { method: 'POST' },
      );
      window.open(res.externalUrl || fallbackUrl, '_blank', 'noopener,noreferrer');
    } catch {
      window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-950">
          NestAssist — Independent Living Directory
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Curated directory of external cleaning, laundry, furniture rental, internet, and moving providers serving Mumbai students.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
        <p>
          <strong>External Directory Disclosure:</strong> External booking,
          payment, fulfilment, and customer support are handled independently by
          each provider. Outbound link clicks are counted transparently to keep
          listings active. Providers are not official NestMate partners unless
          explicitly contracted.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Filter by service category"
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="nm-input w-auto"
        >
          <option value="">All Service Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Mumbai locality"
          value={selectedArea}
          onChange={(e) => setSelectedArea(e.target.value)}
          className="nm-input w-auto"
        >
          <option value="">All Mumbai &amp; MMR Areas</option>
          {MUMBAI_LOCALITIES.map((loc) => (
            <option key={loc.slug} value={loc.name}>
              {loc.name}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="text-sm text-slate-500">Loading directory...</div>
      ) : listings.length === 0 ? (
        <div className="nm-card p-8 text-center text-sm text-slate-500">
          No external service listings match your current filters.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {listings.map((item) => {
            const link = item.links[0];
            return (
              <div key={item.id} className="nm-card flex flex-col justify-between p-5">
                <div>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                    {item.category.name}
                  </span>
                  <h2 className="mt-3 text-base font-bold text-slate-900">
                    {item.title}
                  </h2>
                  <p className="text-xs font-medium text-slate-500">
                    Provider: {item.provider.name}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">
                    {item.description}
                  </p>
                  <p className="mt-3 text-[11px] text-slate-500">
                    Areas: {(item.serviceAreasJson || []).join(', ')}
                  </p>
                  {item.priceSummary && (
                    <p className="mt-1 text-xs font-semibold text-slate-800">
                      Pricing: {item.priceSummary}
                    </p>
                  )}
                </div>

                {link && (
                  <button
                    type="button"
                    onClick={() => handleOutboundClick(link.id, link.externalUrl)}
                    className="mt-4 nm-btn-secondary w-full justify-center text-xs"
                  >
                    {link.label}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
