'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { apiClient } from '../lib/api-client';
import { Button, Input } from '../components/ui';

const HUB_NAME = 'Dare Adeboye Innovation Hub';
const LANDING_LOOKUP_STORAGE_KEY = 'daih_landing_lookup_result';

export default function HomePage() {
  const router = useRouter();
  const [phoneNumber, setPhoneNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleRegisteredLookup = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = phoneNumber.trim();
    if (!trimmed) return;

    setErrorMessage(null);
    setLoading(true);

    try {
      const res = await apiClient<any>('/api/v1/public/visitors/lookup', {
        method: 'POST',
        body: JSON.stringify({ phoneNumber: trimmed }),
      });

      if (typeof window !== 'undefined' && res.data) {
        window.sessionStorage.setItem(
          LANDING_LOOKUP_STORAGE_KEY,
          JSON.stringify({ ...res.data, fromLanding: true }),
        );
      }

      router.push('/check-in?mode=returning');
    } catch (err: any) {
      setErrorMessage(
        err.message || 'No registered visitor found with this phone number. Please register below.',
      );
    } finally {
      setLoading(false);
    }
  };

  const newVisitorHref = phoneNumber.trim()
    ? `/check-in?mode=new&phone=${encodeURIComponent(phoneNumber.trim())}`
    : '/check-in?mode=new';

  return (
    <main className="min-h-[100dvh] w-full bg-[#F7F9FB] flex flex-col lg:grid lg:grid-cols-2 overflow-x-hidden">
      {/* Left Side: Clean Workspace Hero Image (no text overlay) */}
      <section className="relative bg-[#243B53] h-36 sm:h-52 lg:h-auto lg:min-h-screen w-full flex-shrink-0 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/workspace-hero.svg"
          alt={`${HUB_NAME} workspace`}
          className="absolute inset-0 w-full h-full object-cover"
        />
      </section>

      {/* Right Side: Visitor Sign-In Entry (zero staff login links visible) */}
      <section className="flex-1 flex flex-col justify-between px-4 py-4 sm:px-10 sm:py-10 lg:px-16 lg:py-14 bg-[#F7F9FB]">
        <header className="flex items-center gap-2.5 sm:gap-3">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#34526E] text-white flex items-center justify-center font-bold text-sm flex-shrink-0">
            D
          </div>
          <div className="min-w-0">
            <div className="font-bold text-[#111827] text-xs sm:text-sm leading-tight">
              {HUB_NAME}
            </div>
            <div className="text-[11px] text-[#6B7A8C]">Our visitors &middot; Clock In</div>
          </div>
        </header>

        <div className="w-full max-w-md mx-auto my-4 sm:my-6 lg:my-0">
          <div className="mb-4 sm:mb-6">
            <div className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[#6B7A8C] mb-1">
              OUR VISITORS
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#111827] leading-[1.15]">
              Welcome to {HUB_NAME} (DAIH)
            </h1>
            <p className="text-sm sm:text-base text-[#6B7A8C] mt-2 sm:mt-3 leading-relaxed">
              Sign in when you arrive and sign out before leaving
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-[#E6ECF2] p-4 sm:p-7 space-y-4 shadow-xs">
            <form onSubmit={handleRegisteredLookup} className="space-y-3.5">
              <Input
                label="Phone Number (For registered users)"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                placeholder="e.g. 0803 123 4567"
                value={phoneNumber}
                onChange={(e) => {
                  setPhoneNumber(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
              />

              {errorMessage && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs sm:text-sm">
                  {errorMessage}
                </div>
              )}

              <Button
                type="submit"
                isLoading={loading}
                size="lg"
                className="w-full min-h-[50px] sm:min-h-[52px]"
              >
                <span>{loading ? 'Checking...' : 'Continue'}</span>
                {!loading && <ArrowRight className="w-5 h-5 flex-shrink-0" />}
              </Button>
            </form>

            <div className="pt-2 border-t border-[#E6ECF2] text-center">
              <Link
                href={newVisitorHref}
                className="inline-flex items-center justify-center min-h-[44px] px-2 text-sm sm:text-base font-semibold text-[#34526E] hover:text-[#1E3A54] underline underline-offset-4 decoration-[#34526E]/50 hover:decoration-[#1E3A54] transition"
              >
                If you&apos;re new here, click here
              </Link>
            </div>
          </div>
        </div>

        <footer className="text-xs text-[#6B7A8C] pt-2">
          {HUB_NAME} (DAIH) &middot; Clock In
        </footer>
      </section>
    </main>
  );
}
