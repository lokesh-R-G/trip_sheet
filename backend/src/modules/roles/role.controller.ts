import { Request, Response, NextFunction } from 'express';
import { ListRolesQueryDTO } from './role.dto.js';
import { roleService } from './role.service.js';

export class RoleController {
  public listRoles = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const q = req.query as unknown as ListRolesQueryDTO;
      const result = await roleService.listRoles(q);
      res.status(200).json({
        success: true,
        data: result.roles,
        meta: { total: result.total, page: result.page, limit: result.limit },
      });
    } catch (err) {
      next(err);
    }
  };

  public getRoleById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const role = await roleService.getRoleById(req.params.id);
      res.status(200).json({ success: true, data: role });
    } catch (err) {
      next(err);
    }
  };

  public createRole = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      const created = await roleService.createRole(req.body, req.authz!, ip);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  };

  public updateRole = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      const updated = await roleService.updateRole(req.params.id, req.body, req.authz!, ip);
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  public archiveRole = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      const updated = await roleService.archiveRole(
        req.params.id,
        req.body.expectedVersion,
        req.body.reason,
        req.authz!,
        ip
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  public restoreRole = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      const updated = await roleService.restoreRole(
        req.params.id,
        req.body.expectedVersion,
        req.body.reason,
        req.authz!,
        ip
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  public getRolePermissions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const role = await roleService.getRoleById(req.params.id);
      res.status(200).json({ success: true, data: role.permissions });
    } catch (err) {
      next(err);
    }
  };

  public assignPermissions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      const updated = await roleService.assignPermissions(req.params.id, req.body, req.authz!, ip);
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  public getRoleUsers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const role = await roleService.getRoleById(req.params.id);
      res.status(200).json({ success: true, data: role.users });
    } catch (err) {
      next(err);
    }
  };

  public listPermissions = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const permissions = await roleService.listPermissions();
      res.status(200).json({ success: true, data: permissions });
    } catch (err) {
      next(err);
    }
  };

  public listAccessScopes = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const scopes = await roleService.listAccessScopes();
      res.status(200).json({ success: true, data: scopes });
    } catch (err) {
      next(err);
    }
  };
}

export const roleController = new RoleController();
