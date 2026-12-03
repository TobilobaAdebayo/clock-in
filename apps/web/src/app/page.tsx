'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { Button, Input } from '../components/ui';

const HUB_NAME = 'Dare Adeboye Innovation Hub';

export default function HomePage() {
  const router = useRouter();
  const [hostName, setHostName] = useState('');
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vv) return;

    const updateViewport = () => {
      if (window.innerWidth >= 1024) {
        setKeyboardInset(0);
        return;
      }
      const occluded = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setKeyboardInset(occluded > 90 ? Math.round(occluded) : 0);
    };

    updateViewport();
    vv.addEventListener('resize', updateViewport);
    vv.addEventListener('scroll', updateViewport);
    return () => {
      vv.removeEventListener('resize', updateViewport);
      vv.removeEventListener('scroll', updateViewport);
    };
  }, []);

  const isMobileKeyboardActive = isInputFocused || keyboardInset > 0;

  const handleInputFocus = () => {
    setIsInputFocused(true);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.setTimeout(() => {
        contentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    }
  };

  const handleContinue = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = hostName.trim();
    if (!trimmed) return;
    router.push(`/check-in?host=${encodeURIComponent(trimmed)}`);
  };

  return (
    <main
      className="min-h-[100dvh] w-full bg-[#F7F9FB] flex flex-col lg:grid lg:grid-cols-2 overflow-x-hidden"
      style={keyboardInset > 0 ? { paddingBottom: `${keyboardInset}px` } : undefined}
    >
      {/* Left Side: Clean Workspace Hero Image (no text overlay) */}
      <section
        className={`relative bg-[#243B53] w-full flex-shrink-0 overflow-hidden transition-[height] duration-200 lg:h-auto lg:min-h-screen ${
          isMobileKeyboardActive ? 'h-16 sm:h-24' : 'h-48 sm:h-64'
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/workspace-hero.svg"
          alt={`${HUB_NAME} workspace`}
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
      </section>

      {/* Right Side: First Question ("Who are you here to see?") — pure server-checked flow */}
      <section className="flex-1 flex flex-col lg:justify-between px-4 pt-3.5 pb-4 sm:px-10 sm:py-8 lg:px-16 lg:py-14 bg-[#F7F9FB]">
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

        <div
          ref={contentRef}
          className="w-full max-w-md mx-auto mt-5 sm:mt-8 lg:my-0 scroll-mt-3"
        >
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

          <div className="bg-white rounded-2xl border border-[#E6ECF2] p-4 sm:p-7 shadow-xs">
            <form onSubmit={handleContinue} className="space-y-3.5">
              <Input
                label="Who are you here to see?"
                type="text"
                required
                placeholder="e.g. Mr. Tunde, Programs Team, or Co-working"
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                onFocus={handleInputFocus}
                onBlur={() => setIsInputFocused(false)}
              />

              <Button
                type="submit"
                size="lg"
                className="w-full min-h-[48px] sm:min-h-[52px]"
              >
                <span>Continue</span>
                <ArrowRight className="w-5 h-5 flex-shrink-0" />
              </Button>
            </form>
          </div>
        </div>

        <footer className="text-xs text-[#6B7A8C] mt-auto pt-5 lg:mt-0 lg:pt-2">
          {HUB_NAME} (DAIH) &middot; Clock In
        </footer>
      </section>
    </main>
  );
}
