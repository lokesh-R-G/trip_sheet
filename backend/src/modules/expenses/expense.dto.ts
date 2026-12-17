import { z } from 'zod';

const allowedCategories = [
  'tolls',
  'permits',
  'loading & unloading',
  'loading_unloading',
  'parking',
  'repairs',
  'refreshments',
  'rto charges',
  'rto_charges',
  'other operational',
  'other_operational',
  'fuel',
];

export const ExpenseCategorySchema = z.string().refine((val) => {
  return allowedCategories.includes(val.trim().toLowerCase());
}, {
  message: 'Category must be one of: tolls, permits, loading/unloading, parking, repairs, refreshments, rto charges, other operational, fuel',
});

const ISO_TIMESTAMP_WITH_TZ_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/;

export const ExpenseTimestampSchema = z
  .string({ error: 'A valid expense date and time is required' })
  .trim()
  .min(1, 'A valid expense date and time is required')
  .refine((val) => {
    const match = ISO_TIMESTAMP_WITH_TZ_REGEX.exec(val);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    const second = match[6] ? Number(match[6]) : 0;

    if (month < 1 || month > 12 || day < 1 || day > 31) return false;
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return false;

    // Verify calendar date validity (e.g. reject 2026-02-30)
    const utcCheck = new Date(Date.UTC(year, month - 1, day));
    if (
      utcCheck.getUTCFullYear() !== year ||
      utcCheck.getUTCMonth() !== month - 1 ||
      utcCheck.getUTCDate() !== day
    ) {
      return false;
    }

    const parsed = new Date(val);
    return !isNaN(parsed.getTime());
  }, 'A valid expense date and time with timezone (ISO-8601) is required');

export const SubmitTripExpenseSchema = z.object({
  tripId: z.string().uuid('tripId must be a valid UUID'),
  driverId: z.string().uuid('driverId must be a valid UUID').optional().nullable(),
  category: ExpenseCategorySchema,
  description: z.string().min(2).max(500),
  amount: z.union([z.number(), z.string()]).refine((val) => {
    const num = Number(val);
    return !isNaN(num) && num > 0;
  }, 'amount must be a positive number'),
  expenseDate: ExpenseTimestampSchema,
  paymentMethod: z.string().min(2).max(50).default('cash'),
  vendorName: z.string().max(150).optional().nullable(),
  receiptReference: z.string().max(100).optional().nullable(),
  fuelTopUpId: z.string().uuid().optional().nullable(),
  isSettlementEligible: z.boolean().default(true).optional(),
  submittedBy: z.string().min(1).max(100).optional(),
});

export type SubmitTripExpenseInput = z.infer<typeof SubmitTripExpenseSchema>;

export const ReviewTripExpenseSchema = z.object({
  action: z.enum(['approve', 'reject', 'adjust', 'return_for_correction']),
  approvedAmount: z.union([z.number(), z.string()]).optional().refine((val) => {
    if (val === undefined || val === null) return true;
    const num = Number(val);
    return !isNaN(num) && num >= 0;
  }, 'approvedAmount must be non-negative'),
  adjustedAmount: z.union([z.number(), z.string()]).optional().refine((val) => {
    if (val === undefined || val === null) return true;
    const num = Number(val);
    return !isNaN(num) && num >= 0;
  }, 'adjustedAmount must be non-negative'),
  notes: z.string().optional().nullable(),
  comments: z.string().optional().nullable(),
  rejectionReason: z.string().optional().nullable(),
}).refine((data) => {
  if ((data.action === 'reject' || data.action === 'return_for_correction') && !data.rejectionReason) {
    return false;
  }
  return true;
}, {
  message: 'rejectionReason is required when rejecting or returning for correction',
  path: ['rejectionReason'],
});

export type ReviewTripExpenseInput = z.infer<typeof ReviewTripExpenseSchema>;

export const QueryExpenseSchema = z.object({
  tripId: z.string().uuid().optional(),
  category: z.string().optional(),
  approvalStatus: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type QueryExpenseInput = z.infer<typeof QueryExpenseSchema>;
