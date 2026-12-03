import { Attendance, Prisma, Role } from '@prisma/client';
import { prisma } from '../../shared/db/prisma.js';
import { attendanceRepository, AttendanceRepository } from './attendance.repository.js';
import { visitorsRepository, VisitorsRepository } from '../visitors/visitors.repository.js';
import { auditService, AuditService } from '../audit/audit.service.js';
import { parsePagination, createPaginatedResponse } from '../../shared/utils/pagination.js';
import { normalizePhoneNumber } from '../../shared/utils/phone.js';
import { getDayBounds } from '../../shared/utils/time.js';
import { env } from '../../config/env.js';
import { ConflictError, BadRequestError, NotFoundError } from '../../shared/errors/app-error.js';
import { scheduleClockOutReminderCheck } from './reminder.scheduler.js';

export class AttendanceService {
  constructor(
    private repo: AttendanceRepository = attendanceRepository,
    private audit: AuditService = auditService,
    private visitorRepo: VisitorsRepository = visitorsRepository,
  ) {}

  /**
   * Returns true when a session's check-in occurred before today's start-of-day in the workspace timezone.
   * Once a new day breaks, forgotten previous-day sessions no longer count as currently signed in.
   */
  private isFromPreviousDay(checkIn: Date, timezone = env.WORKSPACE_TIMEZONE): boolean {
    const { startOfDay } = getDayBounds(new Date(), timezone);
    return checkIn < startOfDay;
  }

  /**
   * Checks in a visitor with server-generated timestamp.
   * Enforces the active session rule (FR-04, FR-06) for the current day within a transaction.
   * If a visitor forgot to clock out on a previous day, that stale session is auto-closed at end of its day
   * so the visitor can cleanly clock in for the new day.
   */
  async checkIn(visitorId: string, hostName?: string): Promise<Attendance> {
    try {
      return await prisma.$transaction(async (tx) => {
        const existingActive = await this.repo.findActiveByVisitorId(visitorId, tx);
        if (existingActive) {
          if (this.isFromPreviousDay(existingActive.checkIn)) {
            const previousDayEnd = getDayBounds(
              existingActive.checkIn,
              env.WORKSPACE_TIMEZONE,
            ).endOfDay;
            await this.repo.closeSession(existingActive.id, previousDayEnd, tx);
          } else {
            throw new ConflictError(
              'Visitor is already checked in with an active visit session.',
              { activeSessionId: existingActive.id, checkIn: existingActive.checkIn },
            );
          }
        }

        const created = await this.repo.create(visitorId, tx, hostName);
        scheduleClockOutReminderCheck();
        return created;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError('Visitor is already checked in with an active visit session.');
      }
      throw error;
    }
  }

  /**
   * Checks out a visitor from their open session for today with server-generated timestamp (FR-05).
   */
  async checkOut(visitorId: string): Promise<Attendance> {
    return prisma.$transaction(async (tx) => {
      const activeSession = await this.repo.findActiveByVisitorId(visitorId, tx);
      if (!activeSession || this.isFromPreviousDay(activeSession.checkIn)) {
        throw new BadRequestError('No active visit session found. You are not currently checked in.');
      }

      return await this.repo.closeSession(activeSession.id, new Date(), tx);
    });
  }

  /**
   * Checks whether a visitor currently has an open attendance session for today.
   */
  async hasActiveSession(visitorId: string): Promise<boolean> {
    const session = await this.getActiveSession(visitorId);
    return session !== null;
  }

  /**
   * Gets current active session for visitor for today, if any.
   * Previous-day unclosed sessions return null once a new day begins.
   */
  async getActiveSession(visitorId: string): Promise<Attendance | null> {
    const session = await this.repo.findActiveByVisitorId(visitorId);
    if (!session || this.isFromPreviousDay(session.checkIn)) {
      return null;
    }
    return session;
  }

  /**
   * Filtered and paginated attendance records (FR-14).
   */
  async listFiltered(query: Record<string, unknown>) {
    const pagination = parsePagination(query, 10, 100);

    const startDate = query.startDate ? new Date(String(query.startDate)) : undefined;
    const endDate = query.endDate ? new Date(String(query.endDate)) : undefined;
    const status =
      query.status === 'ACTIVE' || query.status === 'CHECKED_OUT'
        ? (query.status as 'ACTIVE' | 'CHECKED_OUT')
        : undefined;
    const search = typeof query.search === 'string' ? query.search : undefined;

    const [attendances, total] = await this.repo.findManyFiltered({
      skip: pagination.skip,
      take: pagination.take,
      startDate,
      endDate,
      status,
      search,
    });

    return createPaginatedResponse(attendances, total, pagination.page, pagination.limit);
  }

  /**
   * Corrects check-in/check-out timestamp with mandatory reason and audit record (FR-17).
   */
  async correctAttendance(
    id: string,
    input: { checkIn?: string; checkOut?: string | null; reason: string },
    actorId: string,
  ): Promise<Attendance> {
    if (!input.reason || input.reason.trim().length < 5) {
      throw new BadRequestError('A valid correction reason of at least 5 characters is required.');
    }

    return prisma.$transaction(async (tx) => {
      const existing = await this.repo.findById(id, tx);
      if (!existing) {
        throw new NotFoundError('Attendance record not found.');
      }

      const newCheckIn = input.checkIn ? new Date(input.checkIn) : existing.checkIn;
      let newCheckOut: Date | null = existing.checkOut;
      if (input.checkOut !== undefined) {
        newCheckOut = input.checkOut ? new Date(input.checkOut) : null;
      }

      if (isNaN(newCheckIn.getTime())) {
        throw new BadRequestError('Invalid checkIn date format.');
      }

      if (newCheckOut && isNaN(newCheckOut.getTime())) {
        throw new BadRequestError('Invalid checkOut date format.');
      }

      if (newCheckOut && newCheckOut <= newCheckIn) {
        throw new BadRequestError('Check-out timestamp must be after check-in timestamp.');
      }

      if (newCheckOut === null) {
        const active = await this.repo.findActiveByVisitorId(existing.visitorId, tx);
        if (active && active.id !== id) {
          throw new ConflictError('Visitor already has another open active session.');
        }
      }

      const updated = await this.repo.updateAttendance(
        id,
        {
          checkIn: newCheckIn,
          checkOut: newCheckOut,
        },
        tx,
      );

      await this.audit.record(
        {
          actorId,
          action: 'ATTENDANCE_CORRECTION',
          recordType: 'ATTENDANCE',
          recordId: id,
          oldValues: {
            checkIn: existing.checkIn.toISOString(),
            checkOut: existing.checkOut ? existing.checkOut.toISOString() : null,
          },
          newValues: {
            checkIn: updated.checkIn.toISOString(),
            checkOut: updated.checkOut ? updated.checkOut.toISOString() : null,
            reason: input.reason.trim(),
          },
        },
        tx,
      );

      return updated;
    });
  }

  /**
   * Lists all currently checked-in visitors in the workspace for today (FR-10).
   */
  async getActiveSessions() {
    const { startOfDay } = getDayBounds(new Date(), env.WORKSPACE_TIMEZONE);
    return this.repo.findActiveSessions(startOfDay);
  }

  /**
   * Receptionist / Security / Super Admin manual check-in: finds existing visitor by email, phone, or name,
   * or registers them if new, and immediately creates an active attendance session with audit logging.
   */
  async manualCheckIn(
    input: {
      fullName: string;
      email?: string | null;
      phoneNumber?: string | null;
      hostName?: string | null;
    },
    actorId: string,
    actorRole?: Role,
  ) {
    const cleanName = input.fullName.trim();
    const cleanEmail = input.email?.trim().toLowerCase() || null;
    const cleanHost = input.hostName?.trim() || undefined;
    const rawPhone = input.phoneNumber?.trim();
    const normalizedPhone = rawPhone ? normalizePhoneNumber(rawPhone) : null;

    try {
      return await prisma.$transaction(async (tx) => {
        // Match existing returning visitor by email first, then phone, then exact full name
        let visitor = cleanEmail ? await this.visitorRepo.findByEmail(cleanEmail, tx) : null;
        if (!visitor && normalizedPhone) {
          visitor = await this.visitorRepo.findByPhoneNumber(normalizedPhone, tx);
        }
        if (!visitor && !cleanEmail && !normalizedPhone) {
          visitor = (await this.visitorRepo.findByFullName(cleanName, tx))[0] || null;
        }
        let createdNewVisitor = false;

        if (!visitor) {
          visitor = await this.visitorRepo.create(
            {
              fullName: cleanName,
              email: cleanEmail,
              phoneNumber: normalizedPhone,
            },
            tx,
          );
          createdNewVisitor = true;
        } else {
          // Backfill email or phone if missing on existing visitor record
          const updates: { email?: string; phoneNumber?: string } = {};
          if (cleanEmail && !visitor.email) {
            updates.email = cleanEmail;
          }
          if (normalizedPhone && !visitor.phoneNumber) {
            updates.phoneNumber = normalizedPhone;
          }
          if (Object.keys(updates).length > 0) {
            visitor = await this.visitorRepo.update(visitor.id, updates, tx);
          }
        }

        const existingActive = await this.repo.findActiveByVisitorId(visitor.id, tx);
        if (existingActive) {
          if (this.isFromPreviousDay(existingActive.checkIn)) {
            const previousDayEnd = getDayBounds(
              existingActive.checkIn,
              env.WORKSPACE_TIMEZONE,
            ).endOfDay;
            await this.repo.closeSession(existingActive.id, previousDayEnd, tx);
          } else {
            throw new ConflictError(
              `${visitor.fullName} is already checked in with an active session.`,
              { activeSessionId: existingActive.id, checkIn: existingActive.checkIn },
            );
          }
        }

        const attendance = await this.repo.create(visitor.id, tx, cleanHost);
        scheduleClockOutReminderCheck();

        await this.audit.record(
          {
            actorId,
            action: actorRole === Role.SECURITY ? 'SECURITY_CHECK_IN' : 'MANUAL_CHECK_IN',
            recordType: 'ATTENDANCE',
            recordId: attendance.id,
            newValues: {
              visitorId: visitor.id,
              fullName: visitor.fullName,
              email: visitor.email,
              phoneNumber: visitor.phoneNumber,
              hostName: cleanHost ?? null,
              createdNewVisitor,
              checkIn: attendance.checkIn.toISOString(),
            },
          },
          tx,
        );

        return {
          visitor:
            actorRole === Role.SECURITY
              ? { id: visitor.id, fullName: visitor.fullName }
              : visitor,
          attendance,
          createdNewVisitor,
        };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictError('Visitor is already checked in with an active visit session.');
      }
      throw error;
    }
  }

  /**
   * Receptionist / Security manual check-out: closes an open attendance session with audit logging.
   */
  async manualCheckOut(attendanceId: string, actorId: string, actorRole?: Role): Promise<Attendance> {
    return prisma.$transaction(async (tx) => {
      const existing = await this.repo.findById(attendanceId, tx);
      if (!existing) {
        throw new NotFoundError('Attendance session not found.');
      }
      if (existing.checkOut) {
        throw new BadRequestError('This visitor has already been signed out.');
      }

      const closed = await this.repo.closeSession(attendanceId, new Date(), tx);

      await this.audit.record(
        {
          actorId,
          action: actorRole === Role.SECURITY ? 'SECURITY_CHECK_OUT' : 'MANUAL_CHECK_OUT',
          recordType: 'ATTENDANCE',
          recordId: attendanceId,
          oldValues: { checkOut: null },
          newValues: { checkOut: closed.checkOut?.toISOString() ?? null },
        },
        tx,
      );

      return closed;
    });
  }
}

export const attendanceService = new AttendanceService();
