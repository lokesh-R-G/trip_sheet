import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Edit3,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Shield,
  Users,
} from 'lucide-react';
import { accessScopesApi, permissionsApi, rolesApi } from '../../services/api';
import { Badge } from '../../components/common/Badge';
import { Modal } from '../../components/common/Modal';
import { useAuth } from '../auth/AuthProvider';

interface RoleSummary {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: 'active' | 'archived';
  isSystem: boolean;
  version: number;
  permissionCount: number;
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

interface PermissionCatalogItem {
  id: string;
  code: string;
  module: string;
  action: string;
  name: string;
  description: string | null;
  supportedScopes: string[];
  isSensitive: boolean;
}

interface AccessScopeItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

interface RoleDetail {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: 'active' | 'archived';
  isSystem: boolean;
  version: number;
  permissions: Array<{
    permissionId: string;
    permissionCode: string;
    module: string;
    name: string;
    scopes: string[];
  }>;
  users: Array<{
    id: string;
    userCode: string;
    fullName: string;
    email: string;
    status: string;
  }>;
}

export const RolesManagementView: React.FC = () => {
  const { user: currentUser, hasPermission } = useAuth();
  const [roles, setRoles] = useState<RoleSummary[]>([]);
  const [catalog, setCatalog] = useState<PermissionCatalogItem[]>([]);
  const [scopes, setScopes] = useState<AccessScopeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('active');

  // Create / Edit modal
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleSummary | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formReason, setFormReason] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Permission matrix modal
  const [matrixRole, setMatrixRole] = useState<RoleDetail | null>(null);
  const [matrixGrants, setMatrixGrants] = useState<Record<string, string[]>>({});
  const [matrixReason, setMatrixReason] = useState('');
  const [matrixSaving, setMatrixSaving] = useState(false);
  const [matrixError, setMatrixError] = useState<string | null>(null);
  const [matrixSearch, setMatrixSearch] = useState('');

  // Archive / Restore modal
  const [statusTarget, setStatusTarget] = useState<RoleSummary | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Users modal
  const [usersModalRole, setUsersModalRole] = useState<RoleDetail | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rolesRes, permsRes, scopesRes] = await Promise.all([
        rolesApi.list({
          page: 1,
          limit: 100,
          search: search.trim() || undefined,
          status: statusFilter === 'all' ? undefined : statusFilter,
        }),
        permissionsApi.list(),
        accessScopesApi.list(),
      ]);
      setRoles(rolesRes.data || []);
      setCatalog(permsRes || []);
      setScopes(scopesRes || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load roles and permission catalogue.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const groupedCatalog = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    const groups: Record<string, PermissionCatalogItem[]> = {};
    for (const item of catalog) {
      if (
        q &&
        !item.code.toLowerCase().includes(q) &&
        !item.name.toLowerCase().includes(q) &&
        !item.module.toLowerCase().includes(q)
      ) {
        continue;
      }
      if (!groups[item.module]) groups[item.module] = [];
      groups[item.module].push(item);
    }
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [catalog, matrixSearch]);

  const openCreateModal = () => {
    setEditingRole(null);
    setFormCode('');
    setFormName('');
    setFormDescription('');
    setFormReason('');
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (role: RoleSummary) => {
    setEditingRole(role);
    setFormCode(role.code);
    setFormName(role.name);
    setFormDescription(role.description || '');
    setFormReason('');
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formReason.trim() || formReason.trim().length < 3) {
      setFormError('Please provide an audit reason (at least 3 characters).');
      return;
    }
    setFormSubmitting(true);
    setFormError(null);
    try {
      if (editingRole) {
        await rolesApi.update(editingRole.id, {
          name: formName.trim(),
          description: formDescription.trim() || null,
          expectedVersion: editingRole.version,
          reason: formReason.trim(),
        });
      } else {
        await rolesApi.create({
          code: formCode.trim().toUpperCase(),
          name: formName.trim(),
          description: formDescription.trim() || null,
          reason: formReason.trim(),
        });
      }
      setIsFormOpen(false);
      await fetchAll();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save role.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const openMatrixModal = async (role: RoleSummary) => {
    setMatrixError(null);
    setMatrixReason('');
    setMatrixSearch('');
    try {
      const detail: RoleDetail = await rolesApi.getById(role.id);
      const initial: Record<string, string[]> = {};
      for (const p of detail.permissions || []) {
        initial[p.permissionCode] = [...p.scopes];
      }
      setMatrixGrants(initial);
      setMatrixRole(detail);
    } catch (err: any) {
      setError(err?.message || 'Failed to load role permissions.');
    }
  };

  const togglePermission = (perm: PermissionCatalogItem) => {
    setMatrixGrants((prev) => {
      const next = { ...prev };
      if (next[perm.code] && next[perm.code].length > 0) {
        delete next[perm.code];
      } else {
        const defaultScope = perm.supportedScopes.includes('ALL')
          ? 'ALL'
          : perm.supportedScopes[0] || 'ALL';
        next[perm.code] = [defaultScope];
      }
      return next;
    });
  };

  const toggleScope = (permCode: string, scopeCode: string) => {
    setMatrixGrants((prev) => {
      const current = prev[permCode] || [];
      const exists = current.includes(scopeCode);
      const updated = exists
        ? current.filter((s) => s !== scopeCode)
        : [...current, scopeCode];
      const next = { ...prev };
      if (updated.length === 0) {
        delete next[permCode];
      } else {
        next[permCode] = updated;
      }
      return next;
    });
  };

  const handleSaveMatrix = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matrixRole) return;
    if (!matrixReason.trim() || matrixReason.trim().length < 3) {
      setMatrixError('Please provide an audit reason (at least 3 characters).');
      return;
    }
    setMatrixSaving(true);
    setMatrixError(null);
    try {
      const grants = Object.entries(matrixGrants)
        .filter(([, scopeCodes]) => scopeCodes.length > 0)
        .map(([permissionCode, scopeCodes]) => ({ permissionCode, scopeCodes }));
      await rolesApi.updatePermissions(matrixRole.id, {
        expectedVersion: matrixRole.version,
        reason: matrixReason.trim(),
        grants,
      });
      setMatrixRole(null);
      await fetchAll();
    } catch (err: any) {
      setMatrixError(err?.message || 'Failed to update role permissions.');
    } finally {
      setMatrixSaving(false);
    }
  };

  const handleConfirmArchiveToggle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusTarget) return;
    if (!statusReason.trim() || statusReason.trim().length < 3) {
      setStatusError('Please provide an audit reason (at least 3 characters).');
      return;
    }
    setStatusSubmitting(true);
    setStatusError(null);
    try {
      if (statusTarget.status === 'active') {
        await rolesApi.archive(statusTarget.id, statusTarget.version, statusReason.trim());
      } else {
        await rolesApi.restore(statusTarget.id, statusTarget.version, statusReason.trim());
      }
      setStatusTarget(null);
      setStatusReason('');
      await fetchAll();
    } catch (err: any) {
      setStatusError(err?.message || 'Failed to update role status.');
    } finally {
      setStatusSubmitting(false);
    }
  };

  const openUsersModal = async (role: RoleSummary) => {
    try {
      const detail: RoleDetail = await rolesApi.getById(role.id);
      setUsersModalRole(detail);
    } catch (err: any) {
      setError(err?.message || 'Failed to load assigned users.');
    }
  };

  const scopeNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of scopes) map[s.code] = s.name;
    return map;
  }, [scopes]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Shield className="w-5 h-5 text-emerald-600" />
            Roles &amp; Permission Matrix
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Configure database-driven roles, capability grants, and permission-level resource scopes.
          </p>
        </div>
        {hasPermission('iam.roles.create') && (
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-lg shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            Create Role
          </button>
        )}
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by role code or name..."
            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-gray-500">Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-emerald-500"
          >
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </select>
        </div>
      </div>

      {/* Role Table */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-8 text-center text-sm text-gray-500">Loading roles...</div>
        ) : roles.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-500">
            No roles match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-600 uppercase tracking-wider">
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Permissions</th>
                  <th className="px-4 py-3">Assigned Users</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 text-sm">
                {roles.map((role) => (
                  <tr key={role.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-gray-900">{role.name}</span>
                        <span className="font-mono text-xs px-1.5 py-0.5 bg-gray-100 text-gray-700 rounded">
                          {role.code}
                        </span>
                        {role.isSystem && (
                          <Badge status="active" label="System Protected" />
                        )}
                      </div>
                      {role.description && (
                        <p className="text-xs text-gray-500 mt-0.5">{role.description}</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        status={role.status === 'active' ? 'active' : 'inactive'}
                        label={role.status === 'active' ? 'Active' : 'Archived'}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => openMatrixModal(role)}
                        className="text-emerald-700 hover:text-emerald-900 font-medium text-xs underline underline-offset-2"
                      >
                        {role.permissionCount} permissions configured
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => openUsersModal(role)}
                        className="inline-flex items-center gap-1 text-gray-700 hover:text-emerald-700 text-xs font-medium"
                      >
                        <Users className="w-3.5 h-3.5" />
                        {role.userCount} users
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button
                        onClick={() => openMatrixModal(role)}
                        className="px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md"
                      >
                        {role.isSystem ? 'View Matrix' : 'Permissions'}
                      </button>
                      {!role.isSystem && (
                        <>
                          {hasPermission('iam.roles.update') && (
                            <button
                              onClick={() => openEditModal(role)}
                              className="p-1.5 text-gray-600 hover:text-gray-900 rounded-md hover:bg-gray-100"
                              title="Edit role"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {hasPermission('iam.roles.archive') && (
                            <button
                              onClick={() => {
                                setStatusTarget(role);
                                setStatusReason('');
                                setStatusError(null);
                              }}
                              className="p-1.5 text-gray-600 hover:text-amber-700 rounded-md hover:bg-amber-50"
                              title={role.status === 'active' ? 'Archive role' : 'Restore role'}
                            >
                              {role.status === 'active' ? (
                                <Archive className="w-4 h-4" />
                              ) : (
                                <RotateCcw className="w-4 h-4" />
                              )}
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Role Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={editingRole ? `Edit Role: ${editingRole.code}` : 'Create Role'}
      >
        <form onSubmit={handleSaveRole} className="space-y-4">
          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
              {formError}
            </div>
          )}
          {!editingRole && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Role Code <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={formCode}
                onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                placeholder="e.g. FLEET_SUPERVISOR"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono uppercase focus:ring-2 focus:ring-emerald-500"
              />
              <p className="text-xs text-gray-500 mt-1">
                3–60 uppercase letters, digits, or underscores. Cannot be changed later.
              </p>
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Display Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="e.g. Fleet Supervisor"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <textarea
              rows={2}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Audit Reason <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={formReason}
              onChange={(e) => setFormReason(e.target.value)}
              placeholder="Reason for creating or updating this role"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={formSubmitting}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
            >
              {formSubmitting ? 'Saving...' : editingRole ? 'Save Changes' : 'Create Role'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Permission Matrix Modal */}
      <Modal
        isOpen={Boolean(matrixRole)}
        onClose={() => setMatrixRole(null)}
        title={
          matrixRole
            ? `Permissions: ${matrixRole.name} (${matrixRole.code})`
            : 'Role Permissions'
        }
        maxWidth="4xl"
      >
        {matrixRole && (
          <form onSubmit={handleSaveMatrix} className="space-y-4">
            {matrixRole.isSystem && (
              <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-xs">
                System-protected role permissions are read-only and cannot be modified.
              </div>
            )}
            {matrixError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
                {matrixError}
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={matrixSearch}
                  onChange={(e) => setMatrixSearch(e.target.value)}
                  placeholder="Filter permissions by module, code, or name..."
                  className="w-full pl-9 pr-3 py-1.5 border border-gray-300 rounded-lg text-sm"
                />
              </div>
              <span className="text-xs text-gray-500">
                {Object.keys(matrixGrants).length} granted
              </span>
            </div>

            <div className="max-h-96 overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-200">
              {groupedCatalog.map(([mod, perms]) => (
                <div key={mod} className="p-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700 mb-2">
                    {mod}
                  </h4>
                  <div className="space-y-2">
                    {perms.map((perm) => {
                      const activeScopes = matrixGrants[perm.code] || [];
                      const isChecked = activeScopes.length > 0;
                      return (
                        <div
                          key={perm.code}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-1.5 px-2 rounded hover:bg-gray-50"
                        >
                          <label className="flex items-start gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={matrixRole.isSystem}
                              checked={isChecked}
                              onChange={() => togglePermission(perm)}
                              className="mt-0.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                            />
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-medium text-gray-900">
                                  {perm.name}
                                </span>
                                <span className="font-mono text-[11px] text-gray-500">
                                  {perm.code}
                                </span>
                                {perm.isSensitive && (
                                  <Badge status="pending" label="Sensitive" />
                                )}
                              </div>
                              {perm.description && (
                                <p className="text-xs text-gray-500">{perm.description}</p>
                              )}
                            </div>
                          </label>
                          <div className="flex flex-wrap items-center gap-1.5 pl-6 sm:pl-0">
                            {perm.supportedScopes.map((sc) => {
                              const selected = activeScopes.includes(sc);
                              return (
                                <button
                                  key={sc}
                                  type="button"
                                  disabled={matrixRole.isSystem}
                                  onClick={() => toggleScope(perm.code, sc)}
                                  title={scopeNameMap[sc] || sc}
                                  className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                                    selected
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-white text-gray-600 border-gray-300 hover:border-emerald-400'
                                  } disabled:opacity-60`}
                                >
                                  {sc}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {!matrixRole.isSystem && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Audit Reason <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={matrixReason}
                  onChange={(e) => setMatrixReason(e.target.value)}
                  placeholder="Describe why these permission grants are being changed"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMatrixRole(null)}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg"
              >
                Close
              </button>
              {!matrixRole.isSystem && (
                <button
                  type="submit"
                  disabled={matrixSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {matrixSaving ? 'Saving...' : 'Save Permissions'}
                </button>
              )}
            </div>
          </form>
        )}
      </Modal>

      {/* Archive / Restore Modal */}
      <Modal
        isOpen={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={
          statusTarget?.status === 'active'
            ? `Archive Role: ${statusTarget.name}`
            : `Restore Role: ${statusTarget?.name}`
        }
      >
        {statusTarget && (
          <form onSubmit={handleConfirmArchiveToggle} className="space-y-4">
            {statusError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
                {statusError}
              </div>
            )}
            <p className="text-sm text-gray-600">
              {statusTarget.status === 'active'
                ? 'Archiving this role immediately revokes its effective permissions from all assigned users.'
                : 'Restoring this role re-enables its configured permissions for assigned users.'}
            </p>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Audit Reason <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder="Reason for status change"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusTarget(null)}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={statusSubmitting}
                className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
              >
                {statusSubmitting ? 'Updating...' : 'Confirm'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Assigned Users Modal */}
      <Modal
        isOpen={Boolean(usersModalRole)}
        onClose={() => setUsersModalRole(null)}
        title={usersModalRole ? `Assigned Users: ${usersModalRole.name}` : 'Assigned Users'}
      >
        {usersModalRole && (
          <div className="space-y-3">
            {usersModalRole.users.length === 0 ? (
              <p className="text-sm text-gray-500">No users currently hold this role.</p>
            ) : (
              <ul className="divide-y divide-gray-200 border border-gray-200 rounded-lg">
                {usersModalRole.users.map((u) => (
                  <li key={u.id} className="px-3 py-2 flex items-center justify-between text-sm">
                    <div>
                      <span className="font-mono text-xs bg-gray-100 px-1.5 py-0.5 rounded mr-2">
                        {u.userCode}
                      </span>
                      <span className="font-medium text-gray-900">{u.fullName}</span>
                      <span className="text-xs text-gray-500 ml-2">{u.email}</span>
                    </div>
                    <Badge status={u.status} label={u.status} />
                  </li>
                ))}
              </ul>
            )}
            <div className="text-right text-xs text-gray-400">
              Logged in as {currentUser?.userCode}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
