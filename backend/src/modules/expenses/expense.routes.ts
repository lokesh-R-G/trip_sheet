import { Router } from 'express';
import { expenseController } from './expense.controller.js';
import { validate } from '../../shared/validation/validate.middleware.js';
import { SubmitTripExpenseSchema, ReviewTripExpenseSchema, QueryExpenseSchema } from './expense.dto.js';
import { z } from 'zod';
import { zUuid } from '../../shared/validation/custom-types.js';
import { requireAuth, requireCsrf, requirePasswordChanged } from '../auth/auth.middleware.js';
import { requirePermission } from '../authorization/authorization.middleware.js';

export const expenseRouter = Router();
expenseRouter.use(requireAuth(), requirePasswordChanged);

const idParamSchema = z.object({ id: zUuid });

expenseRouter.post(
  '/',
  requireCsrf,
  requirePermission('expenses.submit'),
  validate({ body: SubmitTripExpenseSchema }),
  expenseController.submit
);

expenseRouter.post(
  '/:id/review',
  requireCsrf,
  requirePermission('expenses.review'),
  validate({ params: idParamSchema, body: ReviewTripExpenseSchema }),
  expenseController.review
);

expenseRouter.get(
  '/',
  requirePermission('expenses.read'),
  validate({ query: QueryExpenseSchema }),
  expenseController.list
);

expenseRouter.get(
  '/:id',
  requirePermission('expenses.read'),
  validate({ params: idParamSchema }),
  expenseController.getById
);
