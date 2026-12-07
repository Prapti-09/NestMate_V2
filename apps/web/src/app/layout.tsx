import type { Metadata } from 'next';
import React from 'react';
import { AuthProvider } from '@/lib/auth-context';
import { Navbar } from '@/components/Navbar';
import './globals.css';

export const metadata: Metadata = {
  title: 'NestMate 2.0 — Mumbai Student Accommodation & Independent Living',
  description:
    'Discover verified Mumbai PGs, private rooms, and apartments offered directly by individual owners, with NestLedger rental tracking and NestAssist local services.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-stone-50 text-slate-900">
        <AuthProvider>
          <Navbar />
          <main className="flex-1">{children}</main>
          <footer className="border-t border-slate-200 bg-white">
            <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p>
                NestMate 2.0 · Mumbai-first student accommodation marketplace &amp;
                independent-living ecosystem.
              </p>
              <p>
                Rent &amp; deposit payments are made outside NestMate; NestLedger
                tracks records and receipts transparently.
              </p>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
