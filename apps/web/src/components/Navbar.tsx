'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { UserRole } from '@nestmate/shared';
import {
  Bell,
  Building2,
  Compass,
  Heart,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  ReceiptIndianRupee,
  ShieldCheck,
  Sparkles,
  UserCircle2,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { RolePill } from './StatusBadge';

interface NavLink {
  href: string;
  label: string;
}

const PUBLIC_LINKS: NavLink[] = [
  { href: '/', label: 'Home' },
  { href: '/explore', label: 'Explore' },
  { href: '/nestassist', label: 'NestAssist' },
];

const STUDENT_LINKS: NavLink[] = [
  { href: '/', label: 'Home' },
  { href: '/explore', label: 'Explore' },
  { href: '/saved', label: 'Saved' },
  { href: '/requests', label: 'My Requests' },
  { href: '/stays', label: 'My Stay' },
  { href: '/ledger', label: 'NestLedger' },
  { href: '/nestassist', label: 'NestAssist' },
  { href: '/messages', label: 'Messages' },
  { href: '/notifications', label: 'Notifications' },
  { href: '/profile', label: 'Profile' },
];

const OWNER_LINKS: NavLink[] = [
  { href: '/owner', label: 'Overview' },
  { href: '/owner/properties', label: 'My Properties' },
  { href: '/owner/requests', label: 'Rental Requests' },
  { href: '/owner/tenants', label: 'My Tenants' },
  { href: '/owner/rent', label: 'Rent & Bills' },
  { href: '/messages', label: 'Messages' },
  { href: '/notifications', label: 'Notifications' },
  { href: '/owner/profile', label: 'Profile & Verification' },
];

const ADMIN_LINKS: NavLink[] = [
  { href: '/admin', label: 'Analytics' },
  { href: '/admin/verifications', label: 'Verifications' },
  { href: '/admin/listings', label: 'Listings' },
  { href: '/admin/complaints', label: 'Complaints' },
  { href: '/admin/reviews', label: 'Reviews' },
  { href: '/admin/services', label: 'NestAssist' },
  { href: '/admin/audit', label: 'Audit & Settings' },
];

export function Navbar() {
  const { user, logout, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const links = !user
    ? PUBLIC_LINKS
    : user.role === UserRole.OWNER
      ? OWNER_LINKS
      : user.role === UserRole.ADMIN
        ? ADMIN_LINKS
        : STUDENT_LINKS;

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    router.push('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Link
            href={
              user?.role === UserRole.OWNER
                ? '/owner'
                : user?.role === UserRole.ADMIN
                  ? '/admin'
                  : '/'
            }
            className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Building2 className="h-4 w-4" />
            </span>
            <span>NestMate</span>
            <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-xs font-semibold text-indigo-700">
              2.0
            </span>
          </Link>
        </div>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 lg:flex"
        >
          {links.map((item) => {
            const active =
              item.href === '/'
                ? pathname === '/'
                : pathname === item.href ||
                  (item.href !== '/owner' &&
                    item.href !== '/admin' &&
                    pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-2.5 py-1.5 text-sm font-medium transition ${
                  active
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          {!loading && !user && (
            <>
              <Link href="/login" className="nm-btn-secondary py-2">
                Sign in
              </Link>
              <Link href="/register" className="nm-btn-primary py-2">
                Get started
              </Link>
            </>
          )}
          {!loading && user && (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 text-right">
                <span className="max-w-[140px] truncate text-sm font-medium text-slate-800">
                  {user.fullName}
                </span>
                <RolePill role={user.role} />
              </div>
              <Link
                href="/complaints"
                className="rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                Report Issue
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          aria-label="Toggle menu"
          onClick={() => setMobileOpen((v) => !v)}
          className="inline-flex items-center justify-center rounded-xl border border-slate-200 p-2 text-slate-700 lg:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 lg:hidden">
          <div className="flex flex-col gap-1">
            {links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                {item.label}
              </Link>
            ))}
            {user ? (
              <>
                <Link
                  href="/complaints"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Report Issue / Complaints
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="mt-2 nm-btn-secondary w-full justify-center"
                >
                  Sign out ({user.fullName})
                </button>
              </>
            ) : (
              <div className="mt-3 flex gap-2">
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="nm-btn-secondary flex-1"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="nm-btn-primary flex-1"
                >
                  Get started
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
