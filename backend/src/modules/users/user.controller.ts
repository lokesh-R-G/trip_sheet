import { Request, Response, NextFunction } from 'express';
import { userService, UserService } from './user.service.js';
import { userAuthorizationService } from './user-authorization.service.js';
import { authorizationService } from '../authorization/authorization.service.js';
import { ListUsersQueryDTO } from './user.dto.js';

export class UserController {
  constructor(private readonly service: UserService = userService) {}

  public listUsers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = req.query as unknown as ListUsersQueryDTO;
      const result = await this.service.listUsers(query);
      res.status(200).json({
        success: true,
        data: result.users,
        meta: {
          total: result.total,
          page: result.page,
          limit: result.limit,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public getUserById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await this.service.getUserById(req.params.id);
      res.status(200).json({
        success: true,
        data: user,
      });
    } catch (err) {
      next(err);
    }
  };

  public createUser = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      const actor = req.auth!.user;
      const user = await this.service.createUser(req.body, actor, ip);
      res.status(201).json({
        success: true,
        data: user,
      });
    } catch (err) {
      next(err);
    }
  };

  public updateUser = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      const actor = req.auth!.user;
      const user = await this.service.updateUser(req.params.id, req.body, actor, ip);
      res.status(200).json({
        success: true,
        data: user,
      });
    } catch (err) {
      next(err);
    }
  };

  public changeUserStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      const actor = req.auth!.user;
      const user = await this.service.changeUserStatus(req.params.id, req.body, actor, ip);
      res.status(200).json({
        success: true,
        data: user,
      });
    } catch (err) {
      next(err);
    }
  };

  public resendActivation = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      const actor = req.auth!.user;
      const user = await this.service.resendActivation(req.params.id, actor, ip);
      res.status(200).json({
        success: true,
        data: user,
      });
    } catch (err) {
      next(err);
    }
  };

  public getUserRoles = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await userAuthorizationService.getUserRoles(req.params.id);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  public setUserRoles = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      const result = await userAuthorizationService.setUserRoles(
        req.params.id,
        req.body.roleIds,
        req.body.reason,
        req.authz!,
        ip
      );
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  public getUserResourceScopes = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await userAuthorizationService.getUserResourceScopes(req.params.id);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  public setUserResourceScopes = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      const result = await userAuthorizationService.setUserResourceScopes(
        req.params.id,
        req.body.assignments,
        req.body.reason,
        req.authz!,
        ip
      );
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  public getUserEffectivePermissions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ctx = await authorizationService.resolveForUser(req.params.id);
      res.status(200).json({ success: true, data: ctx });
    } catch (err) {
      next(err);
    }
  };
}

export const userController = new UserController();
