'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react';
import { apiClient } from '../../lib/api-client';
import { formatDayAndDate, formatTime } from '../../lib/format-date';
import { PageHeader } from '../layout';
import { Badge, Button, Card } from '../ui';

interface ActiveSession {
  id: string;
  hostName?: string | null;
  checkIn: string;
  visitor: {
    id: string;
    fullName: string;
    email?: string | null;
    phoneNumber: string | null;
  };
}

export function ActiveVisitorsView({ basePath }: { basePath: '/staff' | '/super-admin' }) {
  const [activeList, setActiveList] = useState<ActiveSession[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [dayFilter, setDayFilter] = useState<'ALL' | 'TODAY' | 'EARLIER'>('ALL');
  const [hostFilter, setHostFilter] = useState('');

  const activeFilterCount = (dayFilter !== 'ALL' ? 1 : 0) + (hostFilter.trim() ? 1 : 0);

  const fetchActive = async () => {
    try {
      setLoading(true);
      const res = await apiClient<ActiveSession[]>('/api/v1/attendance/active');
      setActiveList(res.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchActive();
    const interval = setInterval(fetchActive, 15000);
    return () => clearInterval(interval);
  }, []);

  const filteredActive = useMemo(() => {
    const q = search.trim().toLowerCase();
    const hq = hostFilter.trim().toLowerCase();
    const todayKey = new Date().toDateString();

    return activeList.filter((item) => {
      const isToday = new Date(item.checkIn).toDateString() === todayKey;
      if (dayFilter === 'TODAY' && !isToday) return false;
      if (dayFilter === 'EARLIER' && isToday) return false;
      if (hq && !(item.hostName || '').toLowerCase().includes(hq)) return false;
      if (q) {
        const matchesName = item.visitor.fullName.toLowerCase().includes(q);
        const matchesEmail = (item.visitor.email || '').toLowerCase().includes(q);
        const matchesPhone = (item.visitor.phoneNumber || '').toLowerCase().includes(q);
        const matchesHost = (item.hostName || '').toLowerCase().includes(q);
        if (!matchesName && !matchesEmail && !matchesPhone && !matchesHost) return false;
      }
      return true;
    });
  }, [activeList, search, dayFilter, hostFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="DARE ADEBOYE INNOVATION HUB"
        title="Active Visitors"
        description="Visitors currently signed in."
        actions={
          <Button variant="secondary" onClick={fetchActive}>
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </Button>
        }
      />

      {/* Search & Far-Right Filter Icon */}
      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="flex-1 flex items-center gap-2.5 px-3 py-2 border border-[#DCE3EB] rounded-lg bg-white focus-within:ring-2 focus-within:ring-[#34526E]/20 focus-within:border-[#34526E]">
            <Search className="w-4 h-4 text-[#94A3B8] flex-shrink-0" />
            <input
              type="text"
              placeholder="Search active visitors by name, email, phone, or who they came to see..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full text-sm text-[#111827] placeholder:text-[#94A3B8] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-[#6B7A8C] hover:text-[#111827]"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowFilters((prev) => !prev)}
            aria-label="Filter active visitors"
            title="Filter active visitors"
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border text-sm font-medium transition flex-shrink-0 ${showFilters || activeFilterCount > 0
              ? 'border-[#34526E] bg-[#EEF3F7] text-[#1E3A54]'
              : 'border-[#DCE3EB] bg-white text-[#475569] hover:bg-[#F7F9FB]'
              }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span className="hidden sm:inline">Filter</span>
            {activeFilterCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-[#34526E] text-white text-[11px] font-bold flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {showFilters && (
          <div className="pt-3 border-t border-[#E6ECF2] flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6B7A8C]">
                Check-In Day
              </label>
              <select
                value={dayFilter}
                onChange={(e) => setDayFilter(e.target.value as 'ALL' | 'TODAY' | 'EARLIER')}
                className="px-3 py-2 border border-[#DCE3EB] rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#34526E]/20 focus:border-[#34526E]"
              >
                <option value="ALL">All Active</option>
                <option value="TODAY">Checked In Today</option>
                <option value="EARLIER">Earlier Days</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6B7A8C]">
                Here To See
              </label>
              <input
                type="text"
                placeholder="Filter by host..."
                value={hostFilter}
                onChange={(e) => setHostFilter(e.target.value)}
                className="px-3 py-2 border border-[#DCE3EB] rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#34526E]/20 focus:border-[#34526E]"
              />
            </div>

            {activeFilterCount > 0 && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setDayFilter('ALL');
                  setHostFilter('');
                }}
              >
                Reset filters
              </Button>
            )}
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#E6ECF2] bg-[#F9FBFC] flex items-center justify-between text-xs text-[#6B7A8C]">
          <span>
            Currently Signed In: <strong className="text-[#111827]">{filteredActive.length}</strong>
          </span>
        </div>

        {/* Mobile Stacked Cards */}
        <div className="md:hidden divide-y divide-[#EEF2F6]">
          {loading && activeList.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-[#6B7A8C]">
              Loading active visitors...
            </div>
          ) : filteredActive.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-[#6B7A8C]">
              No active visitors match your filter.
            </div>
          ) : (
            filteredActive.map((item) => (
              <div key={item.id} className="p-4 space-y-3 bg-white">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`${basePath}/visitors/${item.visitor.id}`}
                      className="font-semibold text-[#111827] hover:text-[#34526E] text-sm block break-words"
                    >
                      {item.visitor.fullName}
                    </Link>
                    {item.visitor.email && (
                      <div className="text-xs text-[#475569] break-all mt-0.5">
                        {item.visitor.email}
                      </div>
                    )}
                    <div className="font-mono text-xs text-[#6B7A8C] mt-0.5">
                      {item.visitor.phoneNumber || 'No phone'}
                    </div>
                  </div>
                  <Badge tone="success">{formatTime(item.checkIn)}</Badge>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs pt-2 border-t border-[#F1F5F9]">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7A8C]">
                      Here To See
                    </div>
                    <div className="text-[#1F2937] font-medium mt-0.5 break-words">
                      {item.hostName || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7A8C]">
                      Clock-In Day
                    </div>
                    <div className="text-[#1F2937] font-medium mt-0.5">
                      {formatDayAndDate(item.checkIn)}
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#F1F5F9]">
                  <Link
                    href={`${basePath}/visitors/${item.visitor.id}`}
                    className="w-full inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-medium bg-white border border-[#DCE3EB] hover:bg-[#F7F9FB] text-[#374151] transition"
                  >
                    View Profile
                  </Link>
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
                <th className="px-6 py-4 whitespace-nowrap">Visitor</th>
                <th className="px-6 py-4 whitespace-nowrap">Email &amp; Phone</th>
                <th className="px-6 py-4 whitespace-nowrap">Here To See</th>
                <th className="px-6 py-4 whitespace-nowrap">Clock-In Day</th>
                <th className="px-6 py-4 whitespace-nowrap">Clock-In Time</th>
                <th className="px-6 py-4 whitespace-nowrap text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {loading && activeList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-[#6B7A8C]">
                    Loading active visitors...
                  </td>
                </tr>
              ) : filteredActive.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-[#6B7A8C]">
                    No active visitors match your filter.
                  </td>
                </tr>
              ) : (
                filteredActive.map((item) => (
                  <tr key={item.id} className="hover:bg-[#F9FBFC] transition">
                    <td className="px-6 py-4 font-semibold text-[#111827] whitespace-nowrap">
                      <Link
                        href={`${basePath}/visitors/${item.visitor.id}`}
                        className="hover:text-[#34526E]"
                      >
                        {item.visitor.fullName}
                      </Link>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-xs text-[#1F2937] break-all">
                        {item.visitor.email || '—'}
                      </div>
                      {item.visitor.phoneNumber && (
                        <div className="font-mono text-[11px] text-[#6B7A8C] whitespace-nowrap mt-0.5">
                          {item.visitor.phoneNumber}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 text-[#1F2937] whitespace-nowrap">
                      {item.hostName || '—'}
                    </td>
                    <td className="px-6 py-4 font-medium text-[#1F2937] whitespace-nowrap">
                      {formatDayAndDate(item.checkIn)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <Badge tone="success">{formatTime(item.checkIn)}</Badge>
                    </td>
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <Link
                        href={`${basePath}/visitors/${item.visitor.id}`}
                        className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap bg-white border border-[#DCE3EB] hover:bg-[#F7F9FB] text-[#374151] transition"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
