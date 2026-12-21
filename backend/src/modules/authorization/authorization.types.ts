import { AccessScopeCode } from './permission-catalogue.js';

export interface EffectiveRoleSummary {
  id: string;
  code: string;
  name: string;
}

export interface EffectiveAuthorizationContext {
  userId: string;
  userCode: string;
  driverId: string | null;
  authVersion: number;
  isBootstrapAdmin: boolean;
  roles: EffectiveRoleSummary[];
  /**
   * Maps permissionCode -> deduplicated array of granted AccessScopeCodes.
   * Preserves strict per-permission scope isolation.
   */
  permissions: Record<string, AccessScopeCode[]>;
  assignedDriverIds: string[];
  assignedVehicleIds: string[];
}

declare global {
  namespace Express {
    interface Request {
      authz?: EffectiveAuthorizationContext;
    }
  }
}
