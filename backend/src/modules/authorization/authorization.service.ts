import { Prisma } from '@prisma/client';
import { ForbiddenError } from '../../shared/errors/index.js';
import { authorizationRepository, AuthorizationRepository } from './authorization.repository.js';
import { EffectiveAuthorizationContext } from './authorization.types.js';
import { AccessScopeCode } from './permission-catalogue.js';

const CACHE_TTL_MS = 30 * 1000;

interface CacheEntry {
  ctx: EffectiveAuthorizationContext;
  loadedAtMs: number;
}

export class AuthorizationService {
  private readonly cache = new Map<string, CacheEntry>();

  constructor(private readonly repo: AuthorizationRepository = authorizationRepository) {}

  public invalidateAll(): void {
    this.cache.clear();
  }

  public invalidateUser(userId: string): void {
    for (const key of this.cache.keys()) {
      if (key.startsWith(`${userId}:`)) {
        this.cache.delete(key);
      }
    }
  }

  public async resolveForUser(
    userId: string,
    expectedAuthVersion?: number
  ): Promise<EffectiveAuthorizationContext> {
    const now = Date.now();
    if (expectedAuthVersion !== undefined) {
      const cached = this.cache.get(`${userId}:${expectedAuthVersion}`);
      if (cached && now - cached.loadedAtMs < CACHE_TTL_MS) {
        return cached.ctx;
      }
    }

    const row = await this.repo.loadUserAuthorizationState(userId);
    if (!row || row.status !== 'active' || !row.isActivated) {
      throw new ForbiddenError('Account is inactive or not eligible for authorization.');
    }

    const cacheKey = `${row.id}:${row.authVersion}`;
    const cachedByVersion = this.cache.get(cacheKey);
    if (cachedByVersion && now - cachedByVersion.loadedAtMs < CACHE_TTL_MS) {
      return cachedByVersion.ctx;
    }

    const roles = row.userRoles.map((ur) => ({
      id: ur.role.id,
      code: ur.role.code,
      name: ur.role.name,
    }));

    // Strict per-permission scope union (broad read scope never leaks into write/approve)
    const permScopesMap = new Map<string, Set<AccessScopeCode>>();

    for (const ur of row.userRoles) {
      for (const rp of ur.role.rolePermissions) {
        const permCode = rp.permission.code;
        const supported = new Set(rp.permission.supportedScopes);
        if (!permScopesMap.has(permCode)) {
          permScopesMap.set(permCode, new Set<AccessScopeCode>());
        }
        const targetSet = permScopesMap.get(permCode)!;

        for (const s of rp.scopes) {
          const scopeCode = s.scope.code as AccessScopeCode;
          if (scopeCode !== 'NONE' && supported.has(scopeCode)) {
            targetSet.add(scopeCode);
          }
        }
      }
    }

    const permissions: Record<string, AccessScopeCode[]> = {};
    for (const [code, set] of permScopesMap.entries()) {
      if (set.size > 0) {
        permissions[code] = Array.from(set);
      }
    }

    const assignedDriverIds = Array.from(
      new Set(
        row.scopeAssignments
          .filter((a) => a.resourceType === 'driver' && a.scope.code === 'ASSIGNED_DRIVERS')
          .map((a) => a.resourceId)
      )
    );

    const assignedVehicleIds = Array.from(
      new Set(
        row.scopeAssignments
          .filter((a) => a.resourceType === 'vehicle' && a.scope.code === 'ASSIGNED_VEHICLES')
          .map((a) => a.resourceId)
      )
    );

    const ctx: EffectiveAuthorizationContext = {
      userId: row.id,
      userCode: row.userCode,
      driverId: row.driverId,
      authVersion: row.authVersion,
      isBootstrapAdmin: row.isBootstrapAdmin,
      roles,
      permissions,
      assignedDriverIds,
      assignedVehicleIds,
    };

    // Evict stale versions for this user and store bounded entry
    this.invalidateUser(row.id);
    if (this.cache.size > 5000) {
      this.cache.clear();
    }
    this.cache.set(cacheKey, { ctx, loadedAtMs: now });

    return ctx;
  }

  public hasPermission(ctx: EffectiveAuthorizationContext, permissionCode: string): boolean {
    const scopes = ctx.permissions[permissionCode];
    return Array.isArray(scopes) && scopes.some((s) => s !== 'NONE');
  }

  public hasAnyPermission(ctx: EffectiveAuthorizationContext, codes: string[]): boolean {
    return codes.some((c) => this.hasPermission(ctx, c));
  }

  public getScopes(ctx: EffectiveAuthorizationContext, permissionCode: string): AccessScopeCode[] {
    return ctx.permissions[permissionCode] || [];
  }

  public resolveDriverIds(
    ctx: EffectiveAuthorizationContext,
    permissionCode: string
  ): { unrestricted: boolean; driverIds: string[] } {
    const scopes = this.getScopes(ctx, permissionCode);
    if (scopes.includes('ALL')) {
      return { unrestricted: true, driverIds: [] };
    }
    const ids = new Set<string>();
    if (scopes.includes('SELF') && ctx.driverId) {
      ids.add(ctx.driverId);
    }
    if (scopes.includes('ASSIGNED_DRIVERS')) {
      for (const id of ctx.assignedDriverIds) ids.add(id);
    }
    return { unrestricted: false, driverIds: Array.from(ids) };
  }

  public resolveVehicleIds(
    ctx: EffectiveAuthorizationContext,
    permissionCode: string
  ): { unrestricted: boolean; vehicleIds: string[] } {
    const scopes = this.getScopes(ctx, permissionCode);
    if (scopes.includes('ALL')) {
      return { unrestricted: true, vehicleIds: [] };
    }
    const ids = new Set<string>();
    if (scopes.includes('ASSIGNED_VEHICLES')) {
      for (const id of ctx.assignedVehicleIds) ids.add(id);
    }
    return { unrestricted: false, vehicleIds: Array.from(ids) };
  }

  public buildDriverWhere(
    ctx: EffectiveAuthorizationContext,
    permissionCode: string,
    field: 'id' | 'driverId' = 'driverId'
  ): Record<string, unknown> {
    const { unrestricted, driverIds } = this.resolveDriverIds(ctx, permissionCode);
    if (unrestricted) return {};
    if (driverIds.length === 0) {
      return { [field]: { in: [] } };
    }
    return { [field]: { in: driverIds } };
  }

  public buildTripWhere(
    ctx: EffectiveAuthorizationContext,
    permissionCode: string
  ): Prisma.TripWhereInput {
    const scopes = this.getScopes(ctx, permissionCode);
    if (scopes.includes('ALL')) return {};

    const orClauses: Prisma.TripWhereInput[] = [];
    const driverRes = this.resolveDriverIds(ctx, permissionCode);
    if (driverRes.driverIds.length > 0) {
      orClauses.push({ driverId: { in: driverRes.driverIds } });
    }

    const vehicleRes = this.resolveVehicleIds(ctx, permissionCode);
    if (vehicleRes.vehicleIds.length > 0) {
      orClauses.push({ vehicleId: { in: vehicleRes.vehicleIds } });
    }

    if (orClauses.length === 0) {
      return { id: { in: [] } };
    }
    return orClauses.length === 1 ? orClauses[0] : { OR: orClauses };
  }

  public canAccessDriverRecord(
    ctx: EffectiveAuthorizationContext,
    permissionCode: string,
    driverId: string
  ): boolean {
    const { unrestricted, driverIds } = this.resolveDriverIds(ctx, permissionCode);
    return unrestricted || driverIds.includes(driverId);
  }

  public canAccessVehicleRecord(
    ctx: EffectiveAuthorizationContext,
    permissionCode: string,
    vehicleId: string
  ): boolean {
    const { unrestricted, vehicleIds } = this.resolveVehicleIds(ctx, permissionCode);
    return unrestricted || vehicleIds.includes(vehicleId);
  }

  public canAccessTripRecord(
    ctx: EffectiveAuthorizationContext,
    permissionCode: string,
    trip: { driverId: string; vehicleId: string }
  ): boolean {
    const scopes = this.getScopes(ctx, permissionCode);
    if (scopes.includes('ALL')) return true;
    if (this.canAccessDriverRecord(ctx, permissionCode, trip.driverId)) return true;
    if (this.canAccessVehicleRecord(ctx, permissionCode, trip.vehicleId)) return true;
    return false;
  }
}

export const authorizationService = new AuthorizationService();
