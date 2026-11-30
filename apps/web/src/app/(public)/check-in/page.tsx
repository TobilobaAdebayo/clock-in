'use client';

import React, { Suspense, useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Clock, Calendar, History, UserCheck } from 'lucide-react';
import { apiClient } from '../../../lib/api-client';
import { formatDayAndDate, formatTime } from '../../../lib/format-date';
import { Button, Input } from '../../../components/ui';

type Mode =
  | 'clock-in'
  | 'clock-out-lookup'
  | 'clock-out-confirm'
  | 'auto-clocking-out'
  | 'success';

interface LookupData {
  lookupToken: string;
  checkInToken?: string | null;
  checkOutToken?: string | null;
  fullName?: string;
  maskedName: string;
  maskedPhone: string;
  isRegistered?: boolean;
  distinctVisitDays?: number;
  eligibleToRegister?: boolean;
  hasActiveSession: boolean;
  activeSession?: { id: string; checkIn: string } | null;
}

const HUB_NAME = 'Dare Adeboye Innovation Hub';

function CheckInFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const modeParam = searchParams.get('mode');
  const hostParam = searchParams.get('host') || '';
  const emailClockOutToken = searchParams.get('token') || '';
  const autoClockOutTriggeredRef = useRef(false);

  const [mode, setMode] = useState<Mode>(
    emailClockOutToken
      ? 'auto-clocking-out'
      : modeParam === 'clock-out' || modeParam === 'returning'
      ? 'clock-out-lookup'
      : 'clock-in',
  );
  const [loading, setLoading] = useState(false);
  const [registeringDashboard, setRegisteringDashboard] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Arrival Clock-In Form State (Page 2 after "Who are you here to see?")
  const [hostName, setHostName] = useState(hostParam);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');

  // Clock-Out Lookup State (Email or Phone Number)
  const [lookupIdentifier, setLookupIdentifier] = useState('');
  const [lookupResult, setLookupResult] = useState<LookupData | null>(null);
  const [alreadyClockedInNotice, setAlreadyClockedInNotice] = useState<string | null>(null);

  // Full-Screen Welcome / Clock-Out Confirmation State
  const [successInfo, setSuccessInfo] = useState<{
    title: string;
    reminder: string;
    dayLabel: string;
    timestamp: string;
    status: 'CHECKED_IN' | 'CHECKED_OUT';
    visitorIdentifier?: string;
    distinctVisitDays?: number;
    isRegistered?: boolean;
    eligibleToRegister?: boolean;
  } | null>(null);

  const [countdown, setCountdown] = useState(12);

  useEffect(() => {
    router.prefetch('/');
    router.prefetch('/my-visits');
  }, [router]);

  useEffect(() => {
    if (emailClockOutToken) {
      if (autoClockOutTriggeredRef.current) return;
      autoClockOutTriggeredRef.current = true;
      setMode('auto-clocking-out');
      setErrorMessage(null);

      apiClient<any>('/api/v1/public/attendance/check-out', {
        method: 'POST',
        body: JSON.stringify({ actionToken: emailClockOutToken }),
      })
        .then((res) => {
          const now = new Date(res.data?.checkOut || Date.now());
          setSuccessInfo({
            title: `Done! You have clocked out of ${HUB_NAME}`,
            reminder: 'Thank you for visiting today. Please make sure you clock in on your next visit.',
            dayLabel: formatDayAndDate(now, { longMonth: true }),
            timestamp: formatTime(now),
            status: 'CHECKED_OUT',
          });
          setMode('success');
        })
        .catch((err: any) => {
          const msg = String(err?.message || '');
          // If they already clocked out earlier and clicked the link again, still show a clean Done screen
          if (msg.toLowerCase().includes('no active visit session')) {
            const now = new Date();
            setSuccessInfo({
              title: `Done! You are already clocked out of ${HUB_NAME}`,
              reminder: 'Thank you for visiting today. Please make sure you clock in on your next visit.',
              dayLabel: formatDayAndDate(now, { longMonth: true }),
              timestamp: formatTime(now),
              status: 'CHECKED_OUT',
            });
            setMode('success');
          } else {
            setErrorMessage(
              'This clock-out link has expired. Enter your email or phone number below to clock out.',
            );
            setMode('clock-out-lookup');
          }
        });
      return;
    }

    if (hostParam) {
      setHostName(hostParam);
    }
    setAlreadyClockedInNotice(null);
    if (modeParam === 'clock-out' || modeParam === 'returning') {
      setMode('clock-out-lookup');
    } else {
      setMode('clock-in');
    }
  }, [modeParam, hostParam, emailClockOutToken]);

  // Always reset scroll to top on screen transitions so the full DAIH header is immediately visible on mobile
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }, [mode]);

  useEffect(() => {
    if (mode !== 'success') {
      setCountdown(12);
      return;
    }
    const initialSeconds = successInfo?.status === 'CHECKED_OUT' ? 4 : 12;
    setCountdown(initialSeconds);
    const timer = setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [mode, successInfo?.status]);

  const resetFlow = () => {
    setMode(modeParam === 'clock-out' || modeParam === 'returning' ? 'clock-out-lookup' : 'clock-in');
    setFullName('');
    setEmail('');
    setPhoneNumber('');
    setLookupIdentifier('');
    setLookupResult(null);
    setSuccessInfo(null);
    setErrorMessage(null);
    setCountdown(12);
  };

  const handleSuccessDone = () => {
    const completedStatus = successInfo?.status;

    if (completedStatus === 'CHECKED_OUT') {
      router.replace('/');
      return;
    }

    resetFlow();

    if (completedStatus === 'CHECKED_IN') {
      setMode('clock-out-lookup');
      router.replace('/check-in?mode=clock-out');
    }
  };

  useEffect(() => {
    if (mode === 'success' && countdown === 0) {
      handleSuccessDone();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, countdown]);

  // 1. Page 2 Arrival Clock-In: Full Name + Email (mandatory) + Phone (optional) + Host from Page 1
  const handlePortalClockIn = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanHost = hostName.trim();
    if (!cleanHost) {
      setErrorMessage('Please enter who you are here to see.');
      return;
    }

    setErrorMessage(null);
    setLoading(true);

    try {
      const res = await apiClient<any>('/api/v1/public/visitors/clock-in', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          ...(phoneNumber.trim() ? { phoneNumber: phoneNumber.trim() } : {}),
          hostName: cleanHost,
        }),
      });

      const data = res.data!;

      // If this visitor is already clocked in today, prevent double clock-in and take them straight to Clock Out
      if (data.alreadyClockedIn && data.checkOutToken) {
        setLookupResult(data);
        setAlreadyClockedInNotice(
          'You are already clocked in for today. Please clock out before starting a new visit.',
        );
        setMode('clock-out-confirm');
        return;
      }

      const checkInIso = data.attendance?.checkIn || new Date().toISOString();
      const now = new Date(checkInIso);
      const visitorData = data.visitor || {};

      setAlreadyClockedInNotice(null);

      setSuccessInfo({
        title: `Done! Welcome to ${HUB_NAME}`,
        reminder:
          'Please make sure you always clock in whenever you arrive and remember that you must clock out before leaving.',
        dayLabel: formatDayAndDate(now, { longMonth: true }),
        timestamp: formatTime(now),
        status: 'CHECKED_IN',
        visitorIdentifier: email.trim(),
        distinctVisitDays: visitorData.distinctVisitDays ?? 1,
        isRegistered: Boolean(visitorData.isRegistered),
        eligibleToRegister: Boolean(visitorData.eligibleToRegister),
      });
      setMode('success');
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to clock in.');
    } finally {
      setLoading(false);
    }
  };

  // 2. Clock-Out Lookup by Email OR Phone Number
  const handleClockOutLookup = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoading(true);

    try {
      const res = await apiClient<LookupData>('/api/v1/public/visitors/lookup', {
        method: 'POST',
        body: JSON.stringify({ identifier: lookupIdentifier.trim() }),
      });

      const data = res.data!;
      if (!data.hasActiveSession || !data.checkOutToken) {
        setErrorMessage(
          `${data.fullName || 'This visitor'} is not currently clocked in for today.`,
        );
        return;
      }

      setLookupResult(data);
      setMode('clock-out-confirm');
    } catch (err: any) {
      setErrorMessage(err.message || 'No visitor record found with that email or phone number.');
    } finally {
      setLoading(false);
    }
  };

  // 3. Direct 1-tap Clock Out
  const handleDirectClockOut = async () => {
    setErrorMessage(null);
    setLoading(true);

    try {
      const res = await apiClient<any>('/api/v1/public/attendance/check-out', {
        method: 'POST',
        body: JSON.stringify({ actionToken: lookupResult?.checkOutToken }),
      });

      setAlreadyClockedInNotice(null);
      const now = new Date(res.data?.checkOut || Date.now());

      setSuccessInfo({
        title: `Done! You have clocked out of ${HUB_NAME}`,
        reminder: 'Thank you for visiting today. Please make sure you clock in on your next visit.',
        dayLabel: formatDayAndDate(now, { longMonth: true }),
        timestamp: formatTime(now),
        status: 'CHECKED_OUT',
      });
      setMode('success');
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to clock out.');
    } finally {
      setLoading(false);
    }
  };

  // 4. One-click Visit History Registration for frequent visitors (> 3 different visit days)
  const handleRegisterAndOpenHistory = async () => {
    const id = successInfo?.visitorIdentifier;
    if (!id) return;

    try {
      setRegisteringDashboard(true);
      await apiClient('/api/v1/public/visitors/register-dashboard', {
        method: 'POST',
        body: JSON.stringify({ identifier: id }),
      });
      router.push(`/my-visits?id=${encodeURIComponent(id)}`);
    } catch (err: any) {
      setErrorMessage(err.message || 'Could not register for visit history.');
    } finally {
      setRegisteringDashboard(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#F7F9FB] flex flex-col overflow-x-hidden">
      {/* Compact Responsive Top Bar — Full DAIH Name Always Visible */}
      <header className="bg-white border-b border-[#E6ECF2] sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-3.5 sm:px-6 min-h-[54px] py-2 flex items-center justify-between gap-2.5">
          <Link href="/" className="flex items-center gap-2.5 min-w-0 group">
            <div className="w-8 h-8 rounded-lg bg-[#34526E] text-white flex items-center justify-center font-bold text-sm flex-shrink-0">
              D
            </div>
            <div className="min-w-0">
              <div className="font-bold text-[#111827] text-xs sm:text-sm leading-tight">
                {HUB_NAME}
              </div>
              <div className="text-[11px] text-[#6B7A8C] hidden sm:block">Our visitors</div>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-[#6B7A8C]">
              <Calendar className="w-3.5 h-3.5 text-[#34526E]" />
              {formatDayAndDate(new Date())}
            </span>
            <Link
              href="/"
              className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold text-[#34526E] hover:bg-[#EEF3F7] transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Home
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full px-3.5 sm:px-6 pt-3 sm:pt-7 pb-6 sm:pb-10">
        <div
          className={`w-full mx-auto ${
            mode === 'clock-out-confirm' ? 'max-w-3xl' : 'max-w-2xl'
          }`}
        >
          {mode !== 'success' && (
            <div className="mb-3 sm:mb-5 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-1">
              <div>
                <div className="text-[10.5px] sm:text-[11px] font-semibold tracking-[0.06em] uppercase text-[#6B7A8C]">
                  {HUB_NAME.toUpperCase()} &middot; OUR VISITORS
                </div>
                <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-[#111827] mt-0.5">
                  {mode === 'clock-out-lookup' || mode === 'clock-out-confirm'
                    ? 'Clock Out'
                    : 'Clock In'}
                </h1>
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] sm:hidden">
                <Calendar className="w-3.5 h-3.5 text-[#34526E]" />
                {formatDayAndDate(new Date())}
              </div>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-[#E6ECF2] p-4 sm:p-7">
            {errorMessage && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs sm:text-sm">
                {errorMessage}
              </div>
            )}

            {/* 0. AUTOMATIC 1-CLICK CLOCK OUT FROM EMAIL LINK */}
            {mode === 'auto-clocking-out' && (
              <div className="py-10 text-center space-y-3">
                <div className="w-10 h-10 border-4 border-[#34526E] border-t-transparent rounded-full animate-spin mx-auto" />
                <div className="text-base font-semibold text-[#111827]">
                  Clocking you out...
                </div>
                <p className="text-xs text-[#6B7A8C]">Please wait a moment.</p>
              </div>
            )}

            {/* 1. ARRIVAL DETAILS (AFTER "WHO ARE YOU HERE TO SEE?" ON LANDING PAGE) */}
            {mode === 'clock-in' && (
              <form onSubmit={handlePortalClockIn} className="space-y-4">
                {hostParam ? (
                  <div className="p-3.5 rounded-xl bg-[#EEF3F7] border border-[#DCE6EE] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#34526E]">
                        Here to see
                      </div>
                      <div className="text-sm sm:text-base font-bold text-[#111827] mt-0.5 truncate">
                        {hostName}
                      </div>
                    </div>
                    <Link
                      href="/"
                      className="text-xs font-semibold text-[#34526E] hover:underline whitespace-nowrap"
                    >
                      Change
                    </Link>
                  </div>
                ) : (
                  <Input
                    label="Who are you here to see?"
                    type="text"
                    required
                    placeholder="e.g. Mr. Tunde, Programs Team, or Co-working"
                    value={hostName}
                    onChange={(e) => setHostName(e.target.value)}
                  />
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  <Input
                    label="Full Name"
                    type="text"
                    required
                    autoFocus
                    placeholder="e.g. Adebayo Ogunlesi"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />

                  <Input
                    label="Email Address"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    placeholder="e.g. adebayo@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <Input
                  label="Phone Number (Optional)"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="e.g. 0803 123 4567"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                />

                <div className="flex items-center justify-end gap-2.5 pt-1.5 border-t border-[#E6ECF2]">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => router.replace('/')}
                    className="min-h-[44px]"
                  >
                    Back
                  </Button>
                  <Button type="submit" isLoading={loading} className="px-8 min-h-[44px]">
                    {loading ? 'Clocking in...' : 'Clock In'}
                  </Button>
                </div>
              </form>
            )}

            {/* 2. CLOCK-OUT LOOKUP (BY EMAIL OR PHONE NUMBER) */}
            {mode === 'clock-out-lookup' && (
              <form onSubmit={handleClockOutLookup} className="space-y-4">
                <Input
                  label="Enter Your Email Address or Phone Number"
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. adebayo@example.com or 0803 123 4567"
                  value={lookupIdentifier}
                  onChange={(e) => setLookupIdentifier(e.target.value)}
                  helperText="Enter the email address or phone number you used when clocking in today."
                />

                <div className="flex items-center justify-end gap-2.5 pt-1.5">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => router.replace('/')}
                    className="min-h-[44px]"
                  >
                    Cancel
                  </Button>
                  <Button type="submit" isLoading={loading} className="px-7 min-h-[44px]">
                    {loading ? 'Checking...' : 'Continue'}
                  </Button>
                </div>

                <div className="pt-3.5 border-t border-[#E6ECF2] text-center">
                  <Link
                    href="/"
                    className="text-sm font-semibold text-[#34526E] hover:text-[#1E3A54] underline underline-offset-4 transition"
                  >
                    Arriving now? Clock In
                  </Link>
                </div>
              </form>
            )}

            {/* 3. DIRECT 1-TAP CLOCK OUT CONFIRMATION (SHOWS FULL NAME, PHONE MASKED) */}
            {mode === 'clock-out-confirm' && lookupResult && (
              <div className="space-y-5 text-center py-2 sm:py-5">
                {alreadyClockedInNotice && (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm font-medium text-left">
                    {alreadyClockedInNotice}
                  </div>
                )}

                <div className="p-5 sm:p-8 rounded-2xl bg-[#EEF3F7] border border-[#DCE6EE] space-y-2.5 sm:space-y-3">
                  <div className="text-xs font-semibold uppercase tracking-[0.08em] text-[#34526E]">
                    CURRENTLY CLOCKED IN TODAY
                  </div>
                  <h2 className="text-2xl sm:text-4xl font-extrabold text-[#111827] leading-[1.12] tracking-tight">
                    Ready to Clock Out?
                  </h2>
                  <p className="text-sm sm:text-base text-[#475569]">
                    <span className="font-semibold text-[#111827]">
                      {lookupResult.fullName || lookupResult.maskedName}
                    </span>
                    {lookupResult.maskedPhone !== 'Not provided' && (
                      <>
                        {' · '}
                        <span className="font-mono font-semibold">{lookupResult.maskedPhone}</span>
                      </>
                    )}
                  </p>
                  <div className="flex flex-wrap justify-center items-center gap-3 sm:gap-4 text-xs sm:text-base text-[#475569] pt-1">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-[#34526E]" />
                      {formatDayAndDate(new Date(), { longMonth: true })}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-[#34526E]" />
                      {formatTime(new Date())}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-3">
                  <Button
                    type="button"
                    variant="warning"
                    onClick={handleDirectClockOut}
                    isLoading={loading}
                    className="w-full sm:w-auto px-10 py-3 min-h-[48px] sm:min-h-[52px] text-base sm:text-lg"
                  >
                    {loading ? 'Clocking Out...' : 'Clock Out'}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => router.replace('/')}
                    className="w-full sm:w-auto px-6 py-3 min-h-[48px] sm:min-h-[52px] text-base"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {/* 4. FULL-SCREEN WELCOME / CLOCK-OUT CONFIRMATION */}
            {mode === 'success' && successInfo && (
              <div className="fixed inset-0 z-50 bg-[#F7F9FB] flex flex-col p-4 sm:p-10 overflow-y-auto">
                <div className="my-auto w-full max-w-4xl mx-auto bg-white rounded-3xl border border-[#E6ECF2] p-5 sm:p-12 lg:p-14 text-center space-y-4 sm:space-y-6 shadow-sm">
                  <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-[#34526E] text-white flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-8 h-8 sm:w-11 sm:h-11" />
                  </div>

                  <div className="space-y-3 sm:space-y-4">
                    <h2 className="text-2xl sm:text-5xl font-extrabold text-[#111827] leading-[1.12] tracking-tight">
                      {successInfo.title}
                    </h2>

                    <div className="p-3.5 sm:p-5 rounded-2xl bg-[#EEF3F7] border border-[#DCE6EE] text-sm sm:text-lg font-medium text-[#1E3A54] max-w-3xl mx-auto leading-relaxed">
                      {successInfo.reminder}
                    </div>
                  </div>

                  {/* Eligible (> 3 different days) or Already Registered -> Visit History CTA */}
                  {successInfo.status === 'CHECKED_IN' && successInfo.eligibleToRegister && (
                    <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 max-w-2xl mx-auto space-y-2.5">
                      <div className="text-sm sm:text-base font-bold text-emerald-900 flex items-center justify-center gap-2">
                        <UserCheck className="w-5 h-5 text-emerald-700" />
                        You have visited on {successInfo.distinctVisitDays} different days!
                      </div>
                      <p className="text-xs sm:text-sm text-emerald-800">
                        You are now eligible to register and view your personal Visit History Dashboard.
                      </p>
                      <Button
                        type="button"
                        onClick={handleRegisterAndOpenHistory}
                        isLoading={registeringDashboard}
                        className="mt-1"
                      >
                        <History className="w-4 h-4" />
                        {registeringDashboard ? 'Registering...' : 'Register & View Visit History'}
                      </Button>
                    </div>
                  )}

                  {successInfo.status === 'CHECKED_IN' &&
                    successInfo.isRegistered &&
                    successInfo.visitorIdentifier && (
                      <div>
                        <Link
                          href={`/my-visits?id=${encodeURIComponent(successInfo.visitorIdentifier)}`}
                          className="inline-flex items-center gap-2 text-sm font-semibold text-[#34526E] hover:underline"
                        >
                          <History className="w-4 h-4" />
                          View My Visit History Dashboard
                        </Link>
                      </div>
                    )}

                  <div className="inline-flex flex-wrap justify-center items-center gap-2.5 sm:gap-4 px-4 sm:px-5 py-2.5 bg-[#F9FBFC] border border-[#E6ECF2] rounded-2xl text-xs sm:text-base font-semibold text-[#1F2937]">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-[#34526E]" />
                      {successInfo.dayLabel}
                    </span>
                    <span className="text-[#CBD5E1]">|</span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-[#34526E]" />
                      {successInfo.timestamp}
                    </span>
                  </div>

                  <div className="pt-1 sm:pt-2">
                    <Button
                      type="button"
                      onClick={handleSuccessDone}
                      className="w-full sm:w-auto px-10 sm:px-12 py-3.5 min-h-[48px] sm:min-h-[52px] text-base sm:text-lg"
                    >
                      Done ({countdown}s)
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

export default function CheckInPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] bg-[#F7F9FB] flex items-center justify-center text-sm text-[#6B7A8C]">
          Loading...
        </div>
      }
    >
      <CheckInFlow />
    </Suspense>
  );
}
