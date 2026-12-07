'use client';

import React, { useEffect, useState } from 'react';
import { UserRole } from '@nestmate/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface Category {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
}

interface Listing {
  id: string;
  title: string;
  isActive: boolean;
  category: { name: string };
  provider: { name: string };
  links: Array<{ externalUrl: string; outboundClicks: number }>;
}

export default function AdminServicesPage() {
  const { user, loading: authLoading } = useAuth();
  const [categories, setCategories] = useState<Category[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [providerName, setProviderName] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [areas, setAreas] = useState('Powai, Andheri West');

  const load = React.useCallback(() => {
    apiFetch<{ categories: Category[]; listings: Listing[] }>('/admin/services')
      .then((res) => {
        setCategories(res.categories);
        setListings(res.listings);
        setCategoryId((prev) => prev || res.categories[0]?.id || '');
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!authLoading && user?.role === UserRole.ADMIN) load();
  }, [authLoading, user, load]);

  const addListing = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/admin/services/listings', {
      method: 'POST',
      body: JSON.stringify({
        categoryId,
        providerName,
        title,
        description,
        serviceAreas: areas.split(',').map((s) => s.trim()).filter(Boolean),
        externalUrl,
        isActive: true,
      }),
    });
    setProviderName('');
    setTitle('');
    setDescription('');
    setExternalUrl('');
    load();
  };

  const toggleActive = async (id: string, isActive: boolean) => {
    await apiFetch(`/admin/services/listings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !isActive }),
    });
    load();
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 space-y-6">
      <h1 className="text-2xl font-bold text-slate-950">NestAssist Directory Management</h1>

      <form onSubmit={addListing} className="nm-card p-6 space-y-3 text-xs">
        <h2 className="text-base font-bold text-slate-900">Add External Service Provider Listing</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="nm-input">
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <input required placeholder="Provider Name" value={providerName} onChange={(e) => setProviderName(e.target.value)} className="nm-input" />
          <input required placeholder="Service Title" value={title} onChange={(e) => setTitle(e.target.value)} className="nm-input" />
          <input required type="url" placeholder="https://provider.example.com" value={externalUrl} onChange={(e) => setExternalUrl(e.target.value)} className="nm-input" />
          <input required placeholder="Mumbai Areas (comma separated)" value={areas} onChange={(e) => setAreas(e.target.value)} className="nm-input sm:col-span-2" />
        </div>
        <textarea required rows={2} placeholder="Service description" value={description} onChange={(e) => setDescription(e.target.value)} className="nm-input" />
        <button type="submit" className="nm-btn-primary">Add Directory Listing</button>
      </form>

      <div className="space-y-3">
        {listings.map((l) => (
          <div key={l.id} className="nm-card flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
            <div>
              <p className="font-bold text-slate-900">{l.title} ({l.provider.name})</p>
              <p className="text-slate-600">
                {l.category.name} · Outbound clicks: {l.links[0]?.outboundClicks ?? 0}
              </p>
            </div>
            <button
              type="button"
              onClick={() => toggleActive(l.id, l.isActive)}
              className="nm-btn-secondary py-1 text-xs"
            >
              {l.isActive ? 'Deactivate' : 'Activate'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
