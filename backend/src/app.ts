import express, { Request, Response, NextFunction } from 'express';
import { driverRouter } from './modules/drivers/driver.routes.js';
import { statutoryProfileRouter } from './modules/drivers/statutory/statutory-profile.routes.js';
import { attendanceRouter } from './modules/drivers/attendance/attendance.routes.js';
import { tripRouter } from './modules/trips/trip.routes.js';
import { auditRouter } from './modules/audit/audit.routes.js';
import { fuelTopUpRouter } from './modules/fuel/topups/fuel-topup.routes.js';
import { benchmarkRouter } from './modules/fuel/benchmarks/benchmark.routes.js';
import { fuelValuationRouter } from './modules/fuel/valuation/fuel-valuation.routes.js';
import { fuelDeductionRouter } from './modules/fuel/deductions/fuel-deduction.routes.js';
import { advanceRouter } from './modules/advances/advance.routes.js';
import { expenseRouter } from './modules/expenses/expense.routes.js';
import { settlementRouter } from './modules/settlement/settlement.routes.js';
import { vehicleRouter } from './modules/vehicles/vehicle.routes.js';
import { salaryStructureRouter } from './modules/salary-structures/salary-structure.routes.js';
import { payrollRouter } from './modules/payroll/payroll.routes.js';
import { integrationJobRouter } from './modules/integrations/integration-job.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { userRouter } from './modules/users/user.routes.js';
import { securitySettingsRouter } from './modules/security-settings/security-settings.routes.js';
import { adminSessionRouter } from './modules/sessions/admin-session.routes.js';
import {
  accessScopeRouter,
  permissionRouter,
  roleRouter,
} from './modules/roles/role.routes.js';
import { requireAuth, requirePasswordChanged } from './modules/auth/auth.middleware.js';
import { requirePermission } from './modules/authorization/authorization.middleware.js';
import { bataPolicyService } from './modules/bata/bata-policy.service.js';
import { AppError } from './shared/errors/index.js';
import { prisma } from './shared/database/prisma.js';

export const app = express();

// Trust reverse proxy only when explicitly configured
if (process.env.TRUST_PROXY === 'true') {
  app.set('trust proxy', 1);
}

// Explicit credentialed CORS when CORS_ORIGIN is configured (never wildcard with credentials)
const configuredCorsOrigin = process.env.CORS_ORIGIN?.trim();
if (configuredCorsOrigin && configuredCorsOrigin !== '*') {
  const allowedOrigins = configuredCorsOrigin.split(',').map((o) => o.trim()).filter(Boolean);
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-csrf-token,x-actor-id,x-request-id');
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request correlation ID and basic logging
app.use((req: Request, res: Response, next: NextFunction) => {
  const reqId = req.headers['x-request-id'] || `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  res.setHeader('x-request-id', reqId as string);
  next();
});

// Health check endpoint
app.get('/api/v1/health', async (_req: Request, res: Response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({
      success: true,
      data: {
        status: 'healthy',
        database: 'connected',
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err: unknown) {
    res.status(503).json({
      success: false,
      data: {
        status: 'unhealthy',
        database: 'disconnected',
        error: (err as Error).message,
      },
    });
  }
});

// Mount domain routes
app.use('/api/v1/drivers', driverRouter);
app.use('/api/v1', statutoryProfileRouter);
app.use('/api/v1/attendances', attendanceRouter);
app.use('/api/v1/vehicles', vehicleRouter);
app.use('/api/v1/trips', tripRouter);
app.use('/api/v1/audit-logs', auditRouter);
app.use('/api/v1/fuel-topups', fuelTopUpRouter);
app.use('/api/v1/benchmarks', benchmarkRouter);
app.use('/api/v1/fuel-policies', fuelValuationRouter);
app.use('/api/v1/fuel-deductions', fuelDeductionRouter);
app.use('/api/v1/advances', advanceRouter);
app.use('/api/v1/expenses', expenseRouter);
app.use('/api/v1/settlements', settlementRouter);
app.use('/api/v1/salary-structures', salaryStructureRouter);
app.use('/api/v1/payroll', payrollRouter);
app.use('/api/v1/integration-jobs', integrationJobRouter);
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/users', userRouter);
app.use('/api/v1/security-settings', securitySettingsRouter);
app.use('/api/v1/admin', adminSessionRouter);
app.use('/api/v1/roles', roleRouter);
app.use('/api/v1/permissions', permissionRouter);
app.use('/api/v1/access-scopes', accessScopeRouter);

app.get(
  '/api/v1/bata/status',
  requireAuth(),
  requirePasswordChanged,
  requirePermission('bata.read'),
  (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    data: bataPolicyService.getPolicyStatus(),
  });
});

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Endpoint ${req.method} ${req.originalUrl} does not exist.`,
    },
  });
});

// Global error handling middleware
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details && err.details.length > 0 ? err.details : undefined,
      },
    });
    return;
  }

  // Safe fallback for unhandled 500 errors (avoid leaking DB credentials or stack traces)
  console.error('[Unhandled Error]:', err);
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred. Please try again later.',
    },
  });
});
