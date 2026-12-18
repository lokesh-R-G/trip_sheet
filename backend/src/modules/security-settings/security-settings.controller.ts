import { Request, Response, NextFunction } from 'express';
import { securitySettingsService } from './security-settings.service.js';

export class SecuritySettingsController {
  public getSettings = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const settings = await securitySettingsService.getSettings();
      res.status(200).json({ success: true, data: settings });
    } catch (err) {
      next(err);
    }
  };

  public updateSettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      const updated = await securitySettingsService.updateSettings(req.body, req.auth!.user, ip);
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  public getEmailReadiness = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const readiness = await securitySettingsService.getEmailReadiness();
      res.status(200).json({ success: true, data: readiness });
    } catch (err) {
      next(err);
    }
  };

  public verifySmtp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ip = req.ip || req.socket.remoteAddress;
      const result = await securitySettingsService.verifySmtpConnection(req.auth!.user, ip);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };
}

export const securitySettingsController = new SecuritySettingsController();
