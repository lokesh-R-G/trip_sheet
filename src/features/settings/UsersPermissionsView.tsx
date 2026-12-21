import React, { useCallback, useEffect, useState } from 'react';
import {
  UserPlus,
  Search,
  Edit3,
  ShieldAlert,
  Lock,
  Users,
  CheckCircle2,
  Clock,
  Ban,
  ChevronLeft,
  ChevronRight,
  Truck,
  Mail,
  Shield,
  KeyRound,
  Eye,
} from 'lucide-react';
import { Badge } from '../../components/common/Badge';
import { Modal } from '../../components/common/Modal';
import { ApiError, rolesApi, usersApi } from '../../services/api';
import { useFleetStore } from '../../services/store';
import { useAuth } from '../auth/AuthProvider';
import { UserAccount, UserAccountStatus } from '../../types';

const STATUS_OPTIONS: { value: '' | UserAccountStatus; label: string }[] = [
  { value: '', label: 'All Statuses' },
  { value: 'pending_activation', label: 'Pending Activation' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'suspended', label: 'Suspended' },
];

export const UsersPermissionsView: React.FC = () => {
  const { drivers, vehicles } = useFleetStore();
  const { hasPermission } = useAuth();

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 15;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | UserAccountStatus>('');
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isIamDisabled, setIsIamDisabled] = useState(false);

  // Create/Edit Modal
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [formUserCode, setFormUserCode] = useState('');
  const [formFullName, setFormFullName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formDriverId, setFormDriverId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Status Modal
  const [statusTarget, setStatusTarget] = useState<UserAccount | null>(null);
  const [nextStatus, setNextStatus] = useState<UserAccountStatus>('inactive');
  const [statusReason, setStatusReason] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [isStatusSubmitting, setIsStatusSubmitting] = useState(false);
  const [resendingUserId, setResendingUserId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'warning'; text: string } | null>(null);

  // Roles Assignment Modal
  const [rolesTarget, setRolesTarget] = useState<UserAccount | null>(null);
  const [availableRoles, setAvailableRoles] = useState<any[]>([]);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [rolesReason, setRolesReason] = useState('');
  const [rolesSubmitting, setRolesSubmitting] = useState(false);
  const [rolesError, setRolesError] = useState<string | null>(null);

  // Resource Scopes Assignment Modal
  const [scopesTarget, setScopesTarget] = useState<UserAccount | null>(null);
  const [selectedDriverIds, setSelectedDriverIds] = useState<string[]>([]);
  const [selectedVehicleIds, setSelectedVehicleIds] = useState<string[]>([]);
  const [scopesReason, setScopesReason] = useState('');
  const [scopesSubmitting, setScopesSubmitting] = useState(false);
  const [scopesError, setScopesError] = useState<string | null>(null);

  // Effective Permissions Preview Modal
  const [effectiveTarget, setEffectiveTarget] = useState<UserAccount | null>(null);
  const [effectiveData, setEffectiveData] = useState<any | null>(null);
  const [effectiveError, setEffectiveError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setIsLoading(true);
    setApiError(null);
    setIsIamDisabled(false);
    try {
      const res = await usersApi.list({
        page,
        limit,
        search: search.trim() || undefined,
        status: statusFilter || undefined,
      });
      setUsers(res.data || []);
      setTotal(res.meta?.total ?? (res.data?.length || 0));
    } catch (err: any) {
      if (err instanceof ApiError && (err.code === 'IAM_ADMIN_DISABLED' || err.statusCode === 403)) {
        setIsIamDisabled(true);
        setApiError(err.message);
      } else {
        setApiError(err?.message || 'Failed to load user accounts.');
      }
      setUsers([]);
    } finally {
      setIsLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const openRolesModal = async (u: UserAccount) => {
    setRolesTarget(u);
    setRolesReason('');
    setRolesError(null);
    try {
      const [allRolesRes, userRolesRes] = await Promise.all([
        rolesApi.list({ status: 'active', limit: 100 }),
        usersApi.getRoles(u.id),
      ]);
      setAvailableRoles(allRolesRes.data || []);
      setSelectedRoleIds((userRolesRes.activeRoles || []).map((r: any) => r.id));
    } catch (err: any) {
      setRolesError(err?.message || 'Failed to load roles.');
    }
  };

  const handleSaveRoles = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rolesTarget) return;
    if (rolesReason.trim().length < 3) {
      setRolesError('Please provide an audit reason (at least 3 characters).');
      return;
    }
    setRolesSubmitting(true);
    setRolesError(null);
    try {
      await usersApi.updateRoles(rolesTarget.id, {
        roleIds: selectedRoleIds,
        reason: rolesReason.trim(),
      });
      setRolesTarget(null);
      setActionNotice({ type: 'success', text: `Updated roles for ${rolesTarget.userCode}.` });
    } catch (err: any) {
      setRolesError(err?.message || 'Failed to update user roles.');
    } finally {
      setRolesSubmitting(false);
    }
  };

  const openScopesModal = async (u: UserAccount) => {
    setScopesTarget(u);
    setScopesReason('');
    setScopesError(null);
    try {
      const res = await usersApi.getResourceScopes(u.id);
      const active = res.activeAssignments || [];
      setSelectedDriverIds(
        active.filter((a) => a.resourceType === 'driver').map((a) => a.resourceId)
      );
      setSelectedVehicleIds(
        active.filter((a) => a.resourceType === 'vehicle').map((a) => a.resourceId)
      );
    } catch (err: any) {
      setScopesError(err?.message || 'Failed to load resource scope assignments.');
    }
  };

  const handleSaveScopes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scopesTarget) return;
    if (scopesReason.trim().length < 3) {
      setScopesError('Please provide an audit reason (at least 3 characters).');
      return;
    }
    setScopesSubmitting(true);
    setScopesError(null);
    try {
      const assignments = [
        ...selectedDriverIds.map((id) => ({ resourceType: 'driver' as const, resourceId: id })),
        ...selectedVehicleIds.map((id) => ({ resourceType: 'vehicle' as const, resourceId: id })),
      ];
      await usersApi.updateResourceScopes(scopesTarget.id, {
        assignments,
        reason: scopesReason.trim(),
      });
      setScopesTarget(null);
      setActionNotice({
        type: 'success',
        text: `Updated resource scope assignments for ${scopesTarget.userCode}.`,
      });
    } catch (err: any) {
      setScopesError(err?.message || 'Failed to update resource scopes.');
    } finally {
      setScopesSubmitting(false);
    }
  };

  const openEffectiveModal = async (u: UserAccount) => {
    setEffectiveTarget(u);
    setEffectiveData(null);
    setEffectiveError(null);
    try {
      const data = await usersApi.getEffectivePermissions(u.id);
      setEffectiveData(data);
    } catch (err: any) {
      setEffectiveError(err?.message || 'Failed to resolve effective permissions.');
    }
  };

  const openCreateModal = () => {
    setEditingUser(null);
    setFormUserCode('');
    setFormFullName('');
    setFormEmail('');
    setFormPhone('');
    setFormDriverId('');
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (user: UserAccount) => {
    setEditingUser(user);
    setFormUserCode(user.userCode);
    setFormFullName(user.fullName);
    setFormEmail(user.email);
    setFormPhone(user.phone || '');
    setFormDriverId(user.driverId || '');
    setFormError(null);
    setIsFormOpen(true);
  };

  const openStatusModal = (user: UserAccount) => {
    setStatusTarget(user);
    setNextStatus(user.isActivated ? (user.status === 'active' ? 'inactive' : 'active') : 'inactive');
    setStatusReason('');
    setStatusError(null);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!editingUser) {
      if (formUserCode.trim() === '0001') {
        setFormError('User ID "0001" is reserved for the bootstrap super administrator.');
        return;
      }
      if (!/^\d{6,8}$/.test(formUserCode.trim())) {
        setFormError('User ID must be exactly 6 to 8 numeric digits (leading zeros preserved).');
        return;
      }
    }

    if (!formFullName.trim()) {
      setFormError('Full name is required.');
      return;
    }

    if (!formEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formEmail.trim())) {
      setFormError('A valid registered email address is required.');
      return;
    }

    setIsSubmitting(true);
    setActionNotice(null);
    try {
      if (editingUser) {
        await usersApi.update(editingUser.id, {
          fullName: formFullName.trim(),
          email: formEmail.trim(),
          phone: formPhone.trim() || null,
          driverId: editingUser.isBootstrapAdmin ? undefined : (formDriverId || null),
        });
      } else {
        const created = await usersApi.create({
          userCode: formUserCode.trim(),
          fullName: formFullName.trim(),
          email: formEmail.trim(),
          phone: formPhone.trim() || null,
          driverId: formDriverId || null,
        });
        const emailStatus = created?.latestActivationEmail?.status;
        if (emailStatus === 'accepted_by_smtp') {
          setActionNotice({
            type: 'success',
            text: `User ${created.userCode} created (Pending Activation) and activation email accepted by SMTP.`,
          });
        } else {
          const code = created?.latestActivationEmail?.failureCode || 'DELIVERY_FAILED';
          setActionNotice({
            type: 'warning',
            text: `User ${created.userCode} created (Pending Activation), but activation email was not sent (${code}). Use Resend Activation once SMTP is ready.`,
          });
        }
      }
      setIsFormOpen(false);
      await loadUsers();
    } catch (err: any) {
      const detailMsg = err?.details?.[0]?.message;
      setFormError(detailMsg || err?.message || 'Failed to save user account.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusTarget) return;
    setStatusError(null);
    setIsStatusSubmitting(true);
    try {
      await usersApi.changeStatus(statusTarget.id, {
        status: nextStatus,
        reason: statusReason.trim() || undefined,
      });
      setStatusTarget(null);
      await loadUsers();
    } catch (err: any) {
      setStatusError(err?.message || 'Failed to update account status.');
    } finally {
      setIsStatusSubmitting(false);
    }
  };

  const handleResendActivation = async (user: UserAccount) => {
    setResendingUserId(user.id);
    setActionNotice(null);
    setApiError(null);
    try {
      const updated = await usersApi.resendActivation(user.id);
      if (updated?.latestActivationEmail?.status === 'accepted_by_smtp') {
        setActionNotice({
          type: 'success',
          text: `Activation email resent for User ${user.userCode} and accepted by SMTP.`,
        });
      } else {
        const code = updated?.latestActivationEmail?.failureCode || 'DELIVERY_FAILED';
        setActionNotice({
          type: 'warning',
          text: `Activation OTP regenerated for User ${user.userCode}, but SMTP delivery failed (${code}).`,
        });
      }
      await loadUsers();
    } catch (err: any) {
      setApiError(err?.message || 'Failed to resend activation email.');
    } finally {
      setResendingUserId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-gray-900 tracking-tight">
            User Identity Management (Phase 1)
          </h2>
          <p className="text-xs text-gray-500">
            Manage system user identities, 6–8 digit User IDs, and optional driver associations.
            Roles, permissions, and OTP activation are scheduled for subsequent IAM phases.
          </p>
        </div>

        {hasPermission('iam.users.create') && (
          <button
            type="button"
            onClick={openCreateModal}
            disabled={isIamDisabled}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Create User
          </button>
        )}
      </div>

      {/* Phase 3 Security Notice */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2.5 text-xs text-amber-900">
        <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold">Phase 3 IAM Scope:</span>{' '}
          {isIamDisabled
            ? 'User Management requires an authenticated Bootstrap Administrator session (after mandatory password change).'
            : 'Authenticated Bootstrap Administrator access, OTP account activation, and SMTP email delivery tracking are active. RBAC roles and permissions remain scheduled for Phases 5–6.'}
        </div>
      </div>

      {actionNotice && (
        <div
          className={`rounded-xl p-3 border text-xs flex items-center justify-between gap-2 ${
            actionNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <span>{actionNotice.text}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-[11px] font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-xl border border-gray-200 p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search by User ID, full name, or email..."
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value as '' | UserAccountStatus);
          }}
          className="px-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Error State */}
      {apiError && !isIamDisabled && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-center gap-2 text-xs text-rose-800">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{apiError}</span>
        </div>
      )}

      {/* User List */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs">
        {isLoading ? (
          <div className="p-8 text-center text-xs text-gray-500">Loading user accounts...</div>
        ) : isIamDisabled ? (
          <div className="p-8 text-center space-y-2">
            <Lock className="w-8 h-8 text-gray-400 mx-auto" />
            <p className="text-sm font-semibold text-gray-800">User Administration Disabled</p>
            <p className="text-xs text-gray-500 max-w-md mx-auto">
              Phase 1 IAM administration endpoints are restricted in operational environments by default.
            </p>
          </div>
        ) : users.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Users className="w-8 h-8 text-gray-300 mx-auto" />
            <p className="text-sm font-semibold text-gray-700">No users found</p>
            <p className="text-xs text-gray-500">Try adjusting your search or status filter.</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-200 text-xs">
            {users.map((u) => (
              <div
                key={u.id}
                className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-gray-50"
              >
                <div className="flex items-center gap-3 min-w-[240px]">
                  <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0">
                    {u.fullName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-gray-900 bg-gray-100 px-1.5 py-0.5 rounded">
                        {u.userCode}
                      </span>
                      <span className="font-bold text-gray-900 text-sm">{u.fullName}</span>
                      {u.isBootstrapAdmin && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                          Bootstrap Admin
                        </span>
                      )}
                    </div>
                    <div className="text-gray-500 mt-0.5">
                      {u.email}
                      {u.phone ? ` • ${u.phone}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-1 min-w-[180px]">
                  {u.driver ? (
                    <span className="inline-flex items-center gap-1 text-gray-700 font-medium">
                      <Truck className="w-3.5 h-3.5 text-emerald-600" />
                      {u.driver.driverNumber} — {u.driver.fullName}
                    </span>
                  ) : (
                    <span className="text-gray-400">No linked driver</span>
                  )}
                  <span className="inline-flex items-center gap-1 text-[11px] text-gray-500">
                    {u.isActivated ? (
                      <>
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Activated
                      </>
                    ) : (
                      <>
                        <Clock className="w-3 h-3 text-amber-600" />
                        {u.latestActivationEmail?.status === 'accepted_by_smtp'
                          ? 'Activation Email Sent (SMTP Accepted)'
                          : u.latestActivationEmail?.status === 'failed'
                            ? `Email Failed (${u.latestActivationEmail.failureCode || 'ERROR'})`
                            : 'Pending Activation'}
                      </>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <Badge status={u.status} />

                  {!u.isBootstrapAdmin && !u.isActivated && u.status === 'pending_activation' && (
                    <button
                      type="button"
                      disabled={resendingUserId === u.id}
                      onClick={() => handleResendActivation(u)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                      title="Resend activation OTP email"
                    >
                      <Mail className="w-3 h-3" />
                      {resendingUserId === u.id ? 'Sending...' : 'Resend'}
                    </button>
                  )}

                  {hasPermission('iam.users.assign_roles') && (
                    <button
                      type="button"
                      onClick={() => openRolesModal(u)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 text-[11px] font-medium cursor-pointer"
                      title="Assign roles"
                    >
                      <Shield className="w-3 h-3" />
                      Roles
                    </button>
                  )}

                  {hasPermission('iam.users.assign_scopes') && (
                    <button
                      type="button"
                      onClick={() => openScopesModal(u)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 text-[11px] font-medium cursor-pointer"
                      title="Assign driver/vehicle scopes"
                    >
                      <KeyRound className="w-3 h-3" />
                      Scopes
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openEffectiveModal(u)}
                    className="p-1.5 rounded-lg text-gray-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                    title="Preview effective permissions"
                  >
                    <Eye className="w-4 h-4" />
                  </button>

                  {hasPermission('iam.users.update') && (
                    <button
                      type="button"
                      onClick={() => openEditModal(u)}
                      className="p-1.5 rounded-lg text-gray-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                      title="Edit user profile"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  )}

                  {!u.isBootstrapAdmin && hasPermission('iam.users.status') && (
                    <button
                      type="button"
                      onClick={() => openStatusModal(u)}
                      className="p-1.5 rounded-lg text-gray-500 hover:text-amber-700 hover:bg-amber-50 cursor-pointer"
                      title="Change account status"
                    >
                      <Ban className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {!isIamDisabled && total > 0 && (
          <div className="px-4 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between text-xs text-gray-600">
            <span>
              Showing page {page} of {totalPages} ({total} total users)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1 rounded border border-gray-300 bg-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1 rounded border border-gray-300 bg-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={editingUser ? `Edit User (${editingUser.userCode})` : 'Create User Account'}
      >
        <form onSubmit={handleFormSubmit} className="space-y-4 text-xs">
          {formError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
              {formError}
            </div>
          )}

          <div>
            <label className="block font-semibold text-gray-700 mb-1">
              User ID (6–8 numeric digits, leading zeros preserved)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={formUserCode}
              disabled={Boolean(editingUser)}
              onChange={(e) => setFormUserCode(e.target.value)}
              placeholder="e.g. 000123"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono disabled:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1">Full Name</label>
            <input
              type="text"
              value={formFullName}
              onChange={(e) => setFormFullName(e.target.value)}
              placeholder="Full name"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1">
              Registered Email (shared emails allowed)
            </label>
            <input
              type="email"
              value={formEmail}
              onChange={(e) => setFormEmail(e.target.value)}
              placeholder="user@company.com"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1">Phone (Optional)</label>
            <input
              type="text"
              value={formPhone}
              onChange={(e) => setFormPhone(e.target.value)}
              placeholder="+91 ..."
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {!editingUser?.isBootstrapAdmin && (
            <div>
              <label className="block font-semibold text-gray-700 mb-1">
                Linked Driver (Optional 1:1)
              </label>
              <select
                value={formDriverId}
                onChange={(e) => setFormDriverId(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="">None (Non-driver user)</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.driverNumber} — {d.fullName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Saving...' : editingUser ? 'Save Changes' : 'Create User'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Status Change Modal */}
      <Modal
        isOpen={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={statusTarget ? `Account Status (${statusTarget.userCode})` : 'Account Status'}
      >
        <form onSubmit={handleStatusSubmit} className="space-y-4 text-xs">
          {statusError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
              {statusError}
            </div>
          )}

          <div>
            <label className="block font-semibold text-gray-700 mb-1">New Account Status</label>
            <select
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value as UserAccountStatus)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {statusTarget?.isActivated ? (
                <>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="suspended">Suspended</option>
                </>
              ) : (
                <>
                  <option value="pending_activation">Pending Activation</option>
                  <option value="inactive">Inactive</option>
                  <option value="suspended">Suspended</option>
                </>
              )}
            </select>
            {!statusTarget?.isActivated && (
              <p className="text-[11px] text-amber-700 mt-1">
                User cannot be set to Active until OTP activation is completed in Phase 3.
              </p>
            )}
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1">Reason (Optional)</label>
            <input
              type="text"
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              placeholder="Audit reason..."
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStatusTarget(null)}
              className="px-3.5 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isStatusSubmitting}
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {isStatusSubmitting ? 'Updating...' : 'Update Status'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Assign Roles Modal */}
      <Modal
        isOpen={Boolean(rolesTarget)}
        onClose={() => setRolesTarget(null)}
        title={rolesTarget ? `Assign Roles: ${rolesTarget.fullName} (${rolesTarget.userCode})` : 'Assign Roles'}
      >
        <form onSubmit={handleSaveRoles} className="space-y-4 text-xs">
          {rolesError && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg">
              {rolesError}
            </div>
          )}
          <div className="max-h-60 overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-200">
            {availableRoles.map((r) => {
              const checked = selectedRoleIds.includes(r.id);
              return (
                <label
                  key={r.id}
                  className="flex items-start gap-2.5 p-2.5 hover:bg-gray-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedRoleIds((prev) =>
                        prev.includes(r.id) ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                      )
                    }
                    className="mt-0.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <div>
                    <div className="font-semibold text-gray-900">
                      {r.name}{' '}
                      <span className="font-mono text-[11px] text-gray-500">({r.code})</span>
                    </div>
                    {r.description && <div className="text-gray-500">{r.description}</div>}
                  </div>
                </label>
              );
            })}
          </div>
          <div>
            <label className="block font-semibold text-gray-700 mb-1">
              Audit Reason <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={rolesReason}
              onChange={(e) => setRolesReason(e.target.value)}
              placeholder="Reason for role assignment change"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRolesTarget(null)}
              className="px-3.5 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={rolesSubmitting}
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              {rolesSubmitting ? 'Saving...' : 'Save Roles'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Assign Resource Scopes Modal */}
      <Modal
        isOpen={Boolean(scopesTarget)}
        onClose={() => setScopesTarget(null)}
        title={
          scopesTarget
            ? `Resource Scopes: ${scopesTarget.fullName} (${scopesTarget.userCode})`
            : 'Resource Scopes'
        }
        maxWidth="4xl"
      >
        <form onSubmit={handleSaveScopes} className="space-y-4 text-xs">
          {scopesError && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg">
              {scopesError}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <h4 className="font-semibold text-gray-800 mb-1.5">
                Assigned Drivers ({selectedDriverIds.length})
              </h4>
              <div className="max-h-52 overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-100">
                {drivers.map((d) => (
                  <label
                    key={d.id}
                    className="flex items-center gap-2 px-2.5 py-1.5 hover:bg-gray-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedDriverIds.includes(d.id)}
                      onChange={() =>
                        setSelectedDriverIds((prev) =>
                          prev.includes(d.id) ? prev.filter((id) => id !== d.id) : [...prev, d.id]
                        )
                      }
                      className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="font-mono text-[11px] text-gray-500">{d.driverNumber}</span>
                    <span className="text-gray-800">{d.fullName}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <h4 className="font-semibold text-gray-800 mb-1.5">
                Assigned Vehicles ({selectedVehicleIds.length})
              </h4>
              <div className="max-h-52 overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-100">
                {vehicles.map((v) => (
                  <label
                    key={v.id}
                    className="flex items-center gap-2 px-2.5 py-1.5 hover:bg-gray-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedVehicleIds.includes(v.id)}
                      onChange={() =>
                        setSelectedVehicleIds((prev) =>
                          prev.includes(v.id) ? prev.filter((id) => id !== v.id) : [...prev, v.id]
                        )
                      }
                      className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="font-mono text-[11px] text-gray-500">
                      {v.registrationNumber}
                    </span>
                    <span className="text-gray-800">{v.makeModel}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
          <div>
            <label className="block font-semibold text-gray-700 mb-1">
              Audit Reason <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={scopesReason}
              onChange={(e) => setScopesReason(e.target.value)}
              placeholder="Reason for resource scope assignment change"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setScopesTarget(null)}
              className="px-3.5 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={scopesSubmitting}
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              {scopesSubmitting ? 'Saving...' : 'Save Resource Scopes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Effective Permissions Preview Modal */}
      <Modal
        isOpen={Boolean(effectiveTarget)}
        onClose={() => setEffectiveTarget(null)}
        title={
          effectiveTarget
            ? `Effective Permissions: ${effectiveTarget.fullName} (${effectiveTarget.userCode})`
            : 'Effective Permissions'
        }
        maxWidth="4xl"
      >
        <div className="space-y-3 text-xs">
          {effectiveError && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg">
              {effectiveError}
            </div>
          )}
          {!effectiveData && !effectiveError && (
            <div className="py-6 text-center text-gray-500">Resolving effective access...</div>
          )}
          {effectiveData && (
            <>
              <div className="flex flex-wrap gap-1.5 items-center">
                <span className="font-semibold text-gray-700">Active Roles:</span>
                {(effectiveData.roles || []).length === 0 ? (
                  <span className="text-gray-400">None</span>
                ) : (
                  effectiveData.roles.map((r: any) => (
                    <Badge key={r.id} status="active" label={`${r.name} (${r.code})`} />
                  ))
                )}
              </div>
              <div className="text-gray-600">
                Assigned Drivers: <strong>{effectiveData.assignedDriverIds?.length || 0}</strong> •
                Assigned Vehicles: <strong>{effectiveData.assignedVehicleIds?.length || 0}</strong>
              </div>
              <div className="max-h-72 overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-100">
                {Object.entries(effectiveData.permissions || {}).length === 0 ? (
                  <div className="p-4 text-center text-gray-400">No effective permissions.</div>
                ) : (
                  Object.entries(effectiveData.permissions as Record<string, string[]>)
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([perm, sc]) => (
                      <div key={perm} className="px-3 py-2 flex items-center justify-between">
                        <span className="font-mono text-gray-800">{perm}</span>
                        <div className="flex gap-1">
                          {sc.map((s) => (
                            <span
                              key={s}
                              className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))
                )}
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
};
