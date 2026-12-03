'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Search, SlidersHorizontal, X } from 'lucide-react';
import { apiClient } from '../../../lib/api-client';
import { formatShortDayAndDate } from '../../../lib/format-date';
import { PageHeader } from '../../../components/layout';
import { Badge, Button, Card, Input, Modal } from '../../../components/ui';

interface StaffItem {
  id: string;
  fullName: string;
  email: string;
  role: 'SECURITY' | 'RECEPTIONIST' | 'SUPER_ADMIN';
  isActive: boolean;
  twoFactorEnabled?: boolean;
  createdAt: string;
}

export default function StaffAccountsPage() {
  const [staffList, setStaffList] = useState<StaffItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [twoFactorFilter, setTwoFactorFilter] = useState<'ALL' | 'ENABLED' | 'OFF'>('ALL');
  const [showFilters, setShowFilters] = useState(false);
  const [showModal, setShowModal] = useState(false);

  const activeFilterCount =
    (roleFilter ? 1 : 0) + (statusFilter !== 'ALL' ? 1 : 0) + (twoFactorFilter !== 'ALL' ? 1 : 0);

  const filteredStaff = useMemo(() => {
    return staffList.filter((s) => {
      if (statusFilter === 'ACTIVE' && !s.isActive) return false;
      if (statusFilter === 'INACTIVE' && s.isActive) return false;
      if (twoFactorFilter === 'ENABLED' && !s.twoFactorEnabled) return false;
      if (twoFactorFilter === 'OFF' && s.twoFactorEnabled) return false;
      return true;
    });
  }, [staffList, statusFilter, twoFactorFilter]);
  const [editingStaff, setEditingStaff] = useState<StaffItem | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'SECURITY' | 'RECEPTIONIST' | 'SUPER_ADMIN'>('RECEPTIONIST');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchStaff = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        ...(search ? { search } : {}),
        ...(roleFilter ? { role: roleFilter } : {}),
      });
      const res = await apiClient<StaffItem[]>(`/api/v1/staff?${params.toString()}`);
      setStaffList(res.data || []);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStaff();
  }, [search, roleFilter]);

  const openCreateModal = () => {
    setEditingStaff(null);
    setFullName('');
    setEmail('');
    setPassword('');
    setRole('RECEPTIONIST');
    setErrorMsg(null);
    setShowModal(true);
  };

  const openEditModal = (staff: StaffItem) => {
    setEditingStaff(staff);
    setFullName(staff.fullName);
    setEmail(staff.email);
    setPassword('');
    setRole(staff.role);
    setErrorMsg(null);
    setShowModal(true);
  };

  const handleSave = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      setSaving(true);
      if (editingStaff) {
        await apiClient(`/api/v1/staff/${editingStaff.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName,
            email,
            role,
            ...(password ? { password } : {}),
          }),
        });
        setSuccessMsg('Staff account updated.');
      } else {
        if (!password || password.length < 8) {
          setErrorMsg('Password must be at least 8 characters long.');
          return;
        }
        await apiClient('/api/v1/staff', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, password, role }),
        });
        setSuccessMsg('Staff account created.');
      }

      setShowModal(false);
      fetchStaff();
    } catch (err: any) {
      setErrorMsg(err.message || 'Operation failed');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (staff: StaffItem) => {
    if (staff.isActive) {
      if (!confirm(`Deactivate ${staff.fullName}'s account?`)) {
        return;
      }
    }
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      await apiClient(`/api/v1/staff/${staff.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !staff.isActive }),
      });
      setSuccessMsg(`Staff account ${staff.isActive ? 'deactivated' : 'activated'}.`);
      fetchStaff();
    } catch (err: any) {
      alert(err.message || 'Failed to update account status.');
    }
  };

  const resetTwoFactor = async (staff: StaffItem) => {
    if (!confirm(`Reset 2FA for ${staff.fullName}? They will be able to sign in with password only until they re-enable 2FA.`)) {
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      await apiClient(`/api/v1/staff/${staff.id}/reset-2fa`, {
        method: 'POST',
      });
      setSuccessMsg(`2FA has been reset for ${staff.fullName}.`);
      fetchStaff();
    } catch (err: any) {
      alert(err.message || 'Failed to reset 2FA.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="DARE ADEBOYE INNOVATION HUB · SUPER ADMIN"
        title="Staff Accounts"
        description="Create and manage Security, Receptionist, and Super Admin accounts."
        actions={
          <Button onClick={openCreateModal}>
            <Plus className="w-4 h-4" />
            Add staff member
          </Button>
        }
      />

      {successMsg && (
        <div className="p-3.5 bg-emerald-50 text-emerald-800 rounded-xl text-sm font-medium border border-emerald-200">
          {successMsg}
        </div>
      )}

      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="flex-1 flex items-center gap-2.5 px-3 py-2 border border-[#DCE3EB] rounded-lg bg-white focus-within:ring-2 focus-within:ring-[#34526E]/20 focus-within:border-[#34526E]">
            <Search className="w-4 h-4 text-[#94A3B8] flex-shrink-0" />
            <input
              type="text"
              placeholder="Search by name or email..."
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
            aria-label="Filter staff accounts"
            title="Filter staff accounts"
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border text-sm font-medium transition flex-shrink-0 ${
              showFilters || activeFilterCount > 0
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
                Role
              </label>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-3 py-2 border border-[#DCE3EB] rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#34526E]/20 focus:border-[#34526E]"
              >
                <option value="">All Roles</option>
                <option value="SECURITY">Security</option>
                <option value="RECEPTIONIST">Receptionists</option>
                <option value="SUPER_ADMIN">Super Admins</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6B7A8C]">
                Account Status
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
                className="px-3 py-2 border border-[#DCE3EB] rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#34526E]/20 focus:border-[#34526E]"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Deactivated</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6B7A8C]">
                2FA Status
              </label>
              <select
                value={twoFactorFilter}
                onChange={(e) => setTwoFactorFilter(e.target.value as 'ALL' | 'ENABLED' | 'OFF')}
                className="px-3 py-2 border border-[#DCE3EB] rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#34526E]/20 focus:border-[#34526E]"
              >
                <option value="ALL">All</option>
                <option value="ENABLED">2FA Enabled</option>
                <option value="OFF">2FA Off</option>
              </select>
            </div>

            {activeFilterCount > 0 && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setRoleFilter('');
                  setStatusFilter('ALL');
                  setTwoFactorFilter('ALL');
                }}
              >
                Reset filters
              </Button>
            )}
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        {/* Mobile & Tablet Stacked Cards (full details + all actions visible without scrolling) */}
        <div className="lg:hidden divide-y divide-[#EEF2F6]">
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-[#6B7A8C]">
              Loading staff accounts...
            </div>
          ) : filteredStaff.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-[#6B7A8C]">
              No staff accounts found.
            </div>
          ) : (
            filteredStaff.map((s) => (
              <div key={s.id} className="p-4 space-y-3 bg-white">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#111827] text-sm break-words">
                      {s.fullName}
                    </div>
                    <div className="text-xs text-[#6B7A8C] break-all mt-0.5">{s.email}</div>
                  </div>
                  <div className="flex-shrink-0">
                    <Badge tone={s.isActive ? 'success' : 'danger'}>
                      {s.isActive ? 'Active' : 'Deactivated'}
                    </Badge>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs pt-2 border-t border-[#F1F5F9]">
                  <Badge
                    tone={
                      s.role === 'SUPER_ADMIN'
                        ? 'info'
                        : s.role === 'SECURITY'
                        ? 'warning'
                        : 'neutral'
                    }
                  >
                    {s.role.replace('_', ' ')}
                  </Badge>
                  <Badge tone={s.twoFactorEnabled ? 'success' : 'neutral'}>
                    2FA: {s.twoFactorEnabled ? 'Enabled' : 'Off'}
                  </Badge>
                  <span className="text-[#6B7A8C] ml-auto">
                    {formatShortDayAndDate(s.createdAt)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F1F5F9]">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => openEditModal(s)}
                    className="flex-1 min-w-[80px]"
                  >
                    Edit
                  </Button>
                  {s.twoFactorEnabled && (
                    <Button
                      type="button"
                      variant="warning"
                      size="sm"
                      onClick={() => resetTwoFactor(s)}
                      className="flex-1 min-w-[96px]"
                    >
                      Reset 2FA
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant={s.isActive ? 'danger' : 'primary'}
                    size="sm"
                    onClick={() => toggleStatus(s)}
                    className="flex-1 min-w-[96px]"
                  >
                    {s.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left text-sm text-[#475569]">
            <thead className="bg-[#F9FBFC] border-b border-[#E6ECF2] text-[#6B7A8C] text-[11px] uppercase tracking-wider font-semibold">
              <tr>
                <th className="px-6 py-4 whitespace-nowrap">Name</th>
                <th className="px-6 py-4 whitespace-nowrap">Email</th>
                <th className="px-6 py-4 whitespace-nowrap">Role</th>
                <th className="px-6 py-4 whitespace-nowrap">Status</th>
                <th className="px-6 py-4 whitespace-nowrap">2FA</th>
                <th className="px-6 py-4 whitespace-nowrap">Created</th>
                <th className="px-6 py-4 whitespace-nowrap text-right">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-[#6B7A8C]">
                    Loading staff accounts...
                  </td>
                </tr>
              ) : filteredStaff.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-[#6B7A8C]">
                    No staff accounts found.
                  </td>
                </tr>
              ) : (
                filteredStaff.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F9FBFC] transition">
                    <td className="px-6 py-4 font-semibold text-[#111827] whitespace-nowrap">
                      {s.fullName}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">{s.email}</td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <Badge
                        tone={
                          s.role === 'SUPER_ADMIN'
                            ? 'info'
                            : s.role === 'SECURITY'
                            ? 'warning'
                            : 'neutral'
                        }
                      >
                        {s.role.replace('_', ' ')}
                      </Badge>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <Badge tone={s.isActive ? 'success' : 'danger'}>
                        {s.isActive ? 'Active' : 'Deactivated'}
                      </Badge>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <Badge tone={s.twoFactorEnabled ? 'success' : 'neutral'}>
                        {s.twoFactorEnabled ? 'Enabled' : 'Off'}
                      </Badge>
                    </td>
                    <td className="px-6 py-4 text-xs text-[#6B7A8C] whitespace-nowrap">
                      {formatShortDayAndDate(s.createdAt)}
                    </td>
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => openEditModal(s)}
                        >
                          Edit
                        </Button>
                        {s.twoFactorEnabled && (
                          <Button
                            type="button"
                            variant="warning"
                            size="sm"
                            onClick={() => resetTwoFactor(s)}
                          >
                            Reset 2FA
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant={s.isActive ? 'danger' : 'primary'}
                          size="sm"
                          onClick={() => toggleStatus(s)}
                        >
                          {s.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={showModal}
        title={editingStaff ? 'Edit Staff Account' : 'Create Staff Account'}
        onClose={() => setShowModal(false)}
      >
        {errorMsg && (
          <div className="p-3 bg-red-50 text-red-700 rounded-xl text-xs font-medium border border-red-200">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Full Name"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. Grace Adeyemi"
          />

          <Input
            label="Email Address"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="staff@clockin.workspace"
          />

          <Input
            label={editingStaff ? 'New Password (optional)' : 'Password'}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={editingStaff ? 'Leave blank to keep current' : 'Min. 8 characters'}
          />

          <div className="space-y-1.5">
            <label className="block text-[13px] font-semibold text-[#1F2937]">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as any)}
              className="w-full px-3.5 py-2.5 border border-[#DCE3EB] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#34526E]/20 focus:border-[#34526E] bg-white"
            >
              <option value="SECURITY">Security</option>
              <option value="RECEPTIONIST">Receptionist</option>
              <option value="SUPER_ADMIN">Super Admin</option>
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E6ECF2]">
            <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={saving}>
              {saving ? 'Saving...' : editingStaff ? 'Update account' : 'Create account'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
