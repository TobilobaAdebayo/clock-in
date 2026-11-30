import { Router } from 'express';
import { visitorsController } from './visitors.controller.js';
import { validateBody } from '../../shared/middleware/validate.js';
import { publicRateLimiter, lookupRateLimiter } from '../../shared/middleware/rate-limiters.js';
import {
  RegisterVisitorSchema,
  PublicClockInSchema,
  LookupVisitorSchema,
  ConfirmVisitorIdentitySchema,
} from '@clock-in/shared';

export const visitorsPublicRouter: Router = Router();

visitorsPublicRouter.use(publicRateLimiter);

visitorsPublicRouter.post(
  '/clock-in',
  validateBody(PublicClockInSchema),
  visitorsController.clockInFromPortal,
);

visitorsPublicRouter.post(
  '/register',
  validateBody(RegisterVisitorSchema),
  visitorsController.register,
);

visitorsPublicRouter.post(
  '/lookup',
  lookupRateLimiter,
  validateBody(LookupVisitorSchema),
  visitorsController.lookup,
);

visitorsPublicRouter.post(
  '/register-dashboard',
  lookupRateLimiter,
  validateBody(LookupVisitorSchema),
  visitorsController.registerDashboard,
);

visitorsPublicRouter.post(
  '/history',
  lookupRateLimiter,
  validateBody(LookupVisitorSchema),
  visitorsController.getPublicHistory,
);

visitorsPublicRouter.post(
  '/confirm',
  validateBody(ConfirmVisitorIdentitySchema),
  visitorsController.confirm,
);
