import { z } from 'zod';
import { ROLES } from '../constants/index.js';

export const RoleSchema = z.enum(ROLES);

const isPhoneLike = (val: string) => {
  const trimmed = val.trim();
  if (!/^[+\d\s\-().]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
};

const isEmailLike = (val: string) => z.email().safeParse(val.trim()).success;

// Visitor schemas (Public portal: email mandatory, phone optional)
export const RegisterVisitorSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
  email: z.string().trim().toLowerCase().pipe(z.email('Please enter a valid email address')),
  phoneNumber: z
    .string()
    .trim()
    .optional()
    .refine((val) => !val || (val.length >= 7 && val.length <= 20 && isPhoneLike(val)), {
      message: 'Invalid phone number',
    }),
  hostName: z.string().trim().max(150).optional(),
});

export const PublicClockInSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
  email: z.string().trim().toLowerCase().pipe(z.email('Please enter a valid email address')),
  phoneNumber: z
    .string()
    .trim()
    .optional()
    .refine((val) => !val || (val.length >= 7 && val.length <= 20 && isPhoneLike(val)), {
      message: 'Invalid phone number',
    }),
  hostName: z.string().trim().min(1, 'Please enter who you are here to see').max(150),
});

export const LookupVisitorSchema = z
  .object({
    identifier: z.string().trim().optional(),
    email: z.string().trim().optional(),
    phoneNumber: z.string().trim().optional(),
  })
  .refine(
    (data) => {
      const raw = (data.identifier || data.email || data.phoneNumber || '').trim();
      if (!raw) return false;
      return isEmailLike(raw) || (raw.length >= 7 && raw.length <= 20 && isPhoneLike(raw));
    },
    {
      message: 'Please enter a valid email address or phone number',
    },
  );

export const ConfirmVisitorIdentitySchema = z.object({
  lookupToken: z.string().min(1, 'Lookup token is required'),
  confirmationAnswer: z.string().trim().min(1, 'Confirmation is required'),
});

// Attendance schemas
export const CheckInSchema = z.object({
  visitorId: z.uuid().optional(),
  lookupToken: z.string().optional(),
  hostName: z.string().trim().max(150).optional(),
});

export const CheckOutSchema = z.object({
  visitorId: z.uuid().optional(),
  lookupToken: z.string().optional(),
});

// Staff auth schemas
export const LoginSchema = z.object({
  email: z.string().trim().pipe(z.email('Invalid email address')),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const CreateStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().pipe(z.email()),
  password: z.string().min(8),
  role: RoleSchema,
});
