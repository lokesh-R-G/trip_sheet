import { Request, Response, NextFunction } from 'express';
import { userService, UserService } from './user.service.js';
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
}

export const userController = new UserController();
