'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Calendar, CheckCircle2, History, LogOut, UserCheck } from 'lucide-react';
import { apiClient } from '../../../lib/api-client';
import { formatDayAndDate, formatTime } from '../../../lib/format-date';
import { Badge, Button, Card, Input } from '../../../components/ui';

interface VisitHistoryItem {
  id: string;
  hostName?: string | null;
  checkIn: string;
  checkOut: string | null;
}

interface VisitHistoryResponse {
  eligible: boolean;
  isRegistered: boolean;
  distinctVisitDays: number;
  requiredDays: number;
  visitor: {
    fullName: string;
    maskedPhone: string;
    createdAt?: string;
  };
  stats: {
    totalVisits: number;
    thisWeekVisits: number;
    thisMonthVisits: number;
    lastVisitDate: string | null;
    currentlyCheckedIn: boolean;
  } | null;
  checkOutToken: string | null;
  history: VisitHistoryItem[];
}

const HUB_NAME = 'Dare Adeboye Innovation Hub';

function MyVisitsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialId = searchParams.get('id') || '';

  const [identifier, setIdentifier] = useState(initialId);
  const [loading, setLoading] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [clockingOut, setClockingOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [data, setData] = useState<VisitHistoryResponse | null>(null);

  const loadHistory = async (targetId: string) => {
    const trimmed = targetId.trim();
    if (!trimmed) return;

    setErrorMessage(null);
    setStatusMessage(null);
    setLoading(true);

    try {
      const res = await apiClient<VisitHistoryResponse>('/api/v1/public/visitors/history', {
        method: 'POST',
        body: JSON.stringify({ identifier: trimmed }),
      });
      setData(res.data || null);
    } catch (err: any) {
      setData(null);
      setErrorMessage(err.message || 'Could not find a visitor record with that email or phone number.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialId) {
      loadHistory(initialId);
    }
  }, [initialId]);

  const handleSubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    loadHistory(identifier);
  };

  const handleRegisterDashboard = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setRegistering(true);

    try {
      const res = await apiClient<VisitHistoryResponse>('/api/v1/public/visitors/register-dashboard', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim() }),
      });
      setData(res.data || null);
      setStatusMessage('Registration complete! Welcome to your Visit History Dashboard.');
    } catch (err: any) {
      setErrorMessage(err.message || 'Could not complete registration.');
    } finally {
      setRegistering(false);
    }
  };

  const handleClockOut = async () => {
    if (!data?.checkOutToken) return;
    setErrorMessage(null);
    setClockingOut(true);

    try {
      await apiClient('/api/v1/public/attendance/check-out', {
        method: 'POST',
        body: JSON.stringify({ actionToken: data.checkOutToken }),
      });
      router.replace('/');
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to clock out.');
    } finally {
      setClockingOut(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#F7F9FB] flex flex-col overflow-x-hidden">
      <header className="bg-white border-b border-[#E6ECF2] sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-3.5 sm:px-6 min-h-[54px] py-2 flex items-center justify-between gap-2.5">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#34526E] text-white flex items-center justify-center font-bold text-sm flex-shrink-0">
              D
            </div>
            <div className="min-w-0">
              <div className="font-bold text-[#111827] text-xs sm:text-sm leading-tight">
                {HUB_NAME}
              </div>
              <div className="text-[11px] text-[#6B7A8C] hidden sm:block">
                Visitor Visit History
              </div>
            </div>
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold text-[#34526E] hover:bg-[#EEF3F7] transition flex-shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Home
          </Link>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-3.5 sm:px-6 pt-4 sm:pt-7 pb-10 space-y-5">
        <div>
          <div className="text-[10.5px] sm:text-[11px] font-semibold tracking-[0.06em] uppercase text-[#6B7A8C]">
            {HUB_NAME.toUpperCase()} &middot; FREQUENT VISITORS
          </div>
          <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-[#111827] mt-0.5">
            My Visit History
          </h1>
          <p className="text-xs sm:text-sm text-[#6B7A8C] mt-1">
            Visitors who have signed in on more than 3 different days can register and view their complete visit history.
          </p>
        </div>

        {/* Lookup Card */}
        <Card className="p-4 sm:p-6">
          <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
            <div className="flex-1">
              <Input
                label="Email Address or Phone Number"
                type="text"
                required
                placeholder="e.g. adebayo@example.com or 0803 123 4567"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
            </div>
            <Button type="submit" isLoading={loading} className="min-h-[44px] px-6">
              <History className="w-4 h-4" />
              {loading ? 'Loading...' : 'View History'}
            </Button>
          </form>

          {errorMessage && (
            <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs sm:text-sm">
              {errorMessage}
            </div>
          )}

          {statusMessage && (
            <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs sm:text-sm font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}
        </Card>

        {/* Not Yet Eligible (<= 3 Different Visit Days) */}
        {data && !data.isRegistered && !data.eligible && (
          <Card className="p-5 sm:p-7 space-y-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[#6B7A8C]">
                  Visit Frequency Progress
                </div>
                <h2 className="text-xl font-bold text-[#111827] mt-0.5">
                  {data.visitor.fullName}
                </h2>
              </div>
              <Badge tone="info">
                {data.distinctVisitDays} of {data.requiredDays} different days
              </Badge>
            </div>

            <div className="w-full h-2.5 bg-[#EEF3F7] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#34526E] rounded-full transition-all"
                style={{
                  width: `${Math.min(100, Math.round((data.distinctVisitDays / data.requiredDays) * 100))}%`,
                }}
              />
            </div>

            <p className="text-sm text-[#475569]">
              You have visited on <strong>{data.distinctVisitDays}</strong> different{' '}
              {data.distinctVisitDays === 1 ? 'day' : 'days'} so far. Visit on{' '}
              <strong>{Math.max(1, data.requiredDays - data.distinctVisitDays)}</strong> more different{' '}
              {data.requiredDays - data.distinctVisitDays === 1 ? 'day' : 'days'} (more than 3 different days total) to unlock registration and your Visit History Dashboard.
            </p>
          </Card>
        )}

        {/* Eligible to Register (> 3 Different Visit Days, Not Yet Registered) */}
        {data && !data.isRegistered && data.eligible && (
          <Card className="p-5 sm:p-8 bg-[#EEF3F7]/60 border-[#DCE6EE] space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#34526E] text-white flex items-center justify-center flex-shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-[#111827]">
                  Welcome, {data.visitor.fullName}!
                </h2>
                <p className="text-sm text-[#475569] mt-1">
                  You have signed in on <strong>{data.distinctVisitDays} different days</strong>. Register now to unlock your personal Visit History Dashboard.
                </p>
              </div>
            </div>

            <div>
              <Button
                type="button"
                onClick={handleRegisterDashboard}
                isLoading={registering}
                className="min-h-[46px] px-6"
              >
                <UserCheck className="w-4 h-4" />
                {registering ? 'Registering...' : 'Register & View Visit History'}
              </Button>
            </div>
          </Card>
        )}

        {/* Registered Frequent Visitor Dashboard */}
        {data && data.isRegistered && data.stats && (
          <div className="space-y-5">
            <Card className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-xl sm:text-2xl font-bold text-[#111827]">
                    {data.visitor.fullName}
                  </h2>
                  {data.stats.currentlyCheckedIn ? (
                    <Badge tone="success">Active</Badge>
                  ) : (
                    <Badge tone="neutral">Clocked Out</Badge>
                  )}
                </div>
                <div className="text-xs text-[#6B7A8C] mt-1 flex flex-wrap items-center gap-3">
                  {data.visitor.maskedPhone !== 'Not provided' && (
                    <span className="font-mono">{data.visitor.maskedPhone}</span>
                  )}
                  {data.visitor.createdAt && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[#34526E]" />
                      First visit: {formatDayAndDate(data.visitor.createdAt)}
                    </span>
                  )}
                </div>
              </div>

              {data.stats.currentlyCheckedIn && data.checkOutToken && (
                <Button
                  type="button"
                  variant="warning"
                  isLoading={clockingOut}
                  onClick={handleClockOut}
                  className="min-h-[44px]"
                >
                  <LogOut className="w-4 h-4" />
                  {clockingOut ? 'Clocking Out...' : 'Clock Out'}
                </Button>
              )}
            </Card>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="p-4 sm:p-5 rounded-2xl bg-[#EEF3F7] border border-[#DCE6EE]">
                <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#34526E]">
                  Different Days
                </div>
                <div className="text-2xl sm:text-3xl font-bold text-[#1E3A54] mt-1.5">
                  {data.distinctVisitDays}
                </div>
              </div>

              <Card className="p-4 sm:p-5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B7A8C]">
                  Total Visits
                </div>
                <div className="text-2xl sm:text-3xl font-bold text-[#111827] mt-1.5">
                  {data.stats.totalVisits}
                </div>
              </Card>

              <Card className="p-4 sm:p-5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B7A8C]">
                  This Week
                </div>
                <div className="text-2xl sm:text-3xl font-bold text-[#111827] mt-1.5">
                  {data.stats.thisWeekVisits}
                </div>
              </Card>

              <Card className="p-4 sm:p-5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B7A8C]">
                  This Month
                </div>
                <div className="text-2xl sm:text-3xl font-bold text-[#111827] mt-1.5">
                  {data.stats.thisMonthVisits}
                </div>
              </Card>
            </div>

            <Card className="overflow-hidden">
              <div className="px-4 sm:px-6 py-4 border-b border-[#E6ECF2]">
                <h3 className="text-base font-bold text-[#111827]">Your Visit History</h3>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="md:hidden divide-y divide-[#EEF2F6]">
                {data.history.length === 0 ? (
                  <div className="px-4 py-8 text-center text-sm text-[#6B7A8C]">
                    No visits recorded yet.
                  </div>
                ) : (
                  data.history.map((visit) => (
                    <div key={visit.id} className="p-4 space-y-2.5 bg-white text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#111827] text-sm">
                          {formatDayAndDate(visit.checkIn)}
                        </span>
                        {visit.checkOut ? (
                          <Badge tone="neutral">Clocked Out</Badge>
                        ) : (
                          <Badge tone="success">Active</Badge>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-2 pt-2 border-t border-[#F1F5F9]">
                        <div className="col-span-2 min-w-0">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7A8C]">
                            Here To See
                          </div>
                          <div className="text-[#1F2937] font-medium mt-0.5 break-words">
                            {visit.hostName || '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7A8C]">
                            Time In
                          </div>
                          <div className="text-[#475569] mt-0.5">{formatTime(visit.checkIn)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7A8C]">
                            Time Out
                          </div>
                          <div className="text-[#475569] mt-0.5">
                            {visit.checkOut ? formatTime(visit.checkOut) : '—'}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm text-[#475569]">
                  <thead className="bg-[#F9FBFC] border-b border-[#E6ECF2] text-[#6B7A8C] text-[11px] uppercase tracking-wider font-semibold">
                    <tr>
                      <th className="px-6 py-4 whitespace-nowrap">Day &amp; Date</th>
                      <th className="px-6 py-4 whitespace-nowrap">Here To See</th>
                      <th className="px-6 py-4 whitespace-nowrap">Time In</th>
                      <th className="px-6 py-4 whitespace-nowrap">Time Out</th>
                      <th className="px-6 py-4 whitespace-nowrap">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {data.history.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-8 text-center text-[#6B7A8C]">
                          No visits recorded yet.
                        </td>
                      </tr>
                    ) : (
                      data.history.map((visit) => (
                        <tr key={visit.id} className="hover:bg-[#F9FBFC] transition">
                          <td className="px-6 py-4 font-semibold text-[#111827] whitespace-nowrap">
                            {formatDayAndDate(visit.checkIn)}
                          </td>
                          <td className="px-6 py-4 text-[#1F2937] whitespace-nowrap">
                            {visit.hostName || '—'}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            {formatTime(visit.checkIn)}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            {visit.checkOut ? formatTime(visit.checkOut) : '—'}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            {visit.checkOut ? (
                              <Badge tone="neutral">Clocked Out</Badge>
                            ) : (
                              <Badge tone="success">Active</Badge>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}

export default function MyVisitsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] bg-[#F7F9FB] flex items-center justify-center text-sm text-[#6B7A8C]">
          Loading...
        </div>
      }
    >
      <MyVisitsContent />
    </Suspense>
  );
}
