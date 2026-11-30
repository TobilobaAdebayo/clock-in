import { visitorsRepository, VisitorsRepository } from './visitors.repository.js';
import { attendanceService } from '../attendance/attendance.service.js';
import { normalizePhoneNumber, maskPhoneNumber, maskName } from '../../shared/utils/phone.js';
import { signLookupToken, verifyLookupToken, hmacDigest, safeCompare } from '../../shared/utils/crypto.js';
import { parsePagination, createPaginatedResponse } from '../../shared/utils/pagination.js';
import { env } from '../../config/env.js';
import { ConflictError, NotFoundError, BadRequestError } from '../../shared/errors/app-error.js';

export interface RegisterVisitorDto {
  fullName: string;
  email: string;
  phoneNumber?: string | null;
  hostName?: string;
}

export interface PublicClockInDto {
  fullName: string;
  email: string;
  phoneNumber?: string | null;
  hostName: string;
}

const REQUIRED_DISTINCT_DAYS_FOR_REGISTRATION = 4; // Must have signed in MORE than 3 times on different days (> 3)

const looksLikePhoneNumber = (input: string): boolean => {
  const trimmed = input.trim();
  if (!/^[+\d\s\-().]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
};

const looksLikeEmail = (input: string): boolean => {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.trim());
};

export class VisitorsService {
  constructor(private repo: VisitorsRepository = visitorsRepository) {}

  private async findByEmailOrPhone(identifier: string) {
    const trimmed = identifier.trim();

    if (looksLikeEmail(trimmed)) {
      const visitor = await this.repo.findByEmail(trimmed.toLowerCase());
      return { visitor, matchedBy: 'email' as const };
    }

    if (looksLikePhoneNumber(trimmed)) {
      const normalizedPhone = normalizePhoneNumber(trimmed);
      const visitor = await this.repo.findByPhoneNumber(normalizedPhone);
      return { visitor, matchedBy: 'phone' as const };
    }

    throw new BadRequestError('Please enter a valid email address or phone number.');
  }

  /**
   * Public visitor arrival flow (after answering "Who are you here to see?"):
   * Email & Full Name are mandatory, Phone Number is optional.
   * Matches existing visitors by email or phone number, or creates a new visitor record,
   * and clocks them in immediately. Returns visit frequency and registration eligibility (> 3 different days).
   */
  async clockInFromPortal(data: PublicClockInDto) {
    const cleanName = data.fullName.trim();
    const cleanEmail = data.email.trim().toLowerCase();
    const cleanHost = data.hostName.trim();
    const rawPhone = data.phoneNumber?.trim();
    const normalizedPhone = rawPhone ? normalizePhoneNumber(rawPhone) : null;

    if (!cleanEmail || !looksLikeEmail(cleanEmail)) {
      throw new BadRequestError('A valid email address is required.');
    }
    if (!cleanHost) {
      throw new BadRequestError('Please enter who you are here to see.');
    }

    let visitor = await this.repo.findByEmail(cleanEmail);
    if (!visitor && normalizedPhone) {
      visitor = await this.repo.findByPhoneNumber(normalizedPhone);
    }

    if (visitor) {
      // Backfill missing email or phone number on existing visitor profile if not taken by another visitor
      const updates: { email?: string; phoneNumber?: string; fullName?: string } = {};
      if (!visitor.email) {
        const emailOwner = await this.repo.findByEmail(cleanEmail);
        if (!emailOwner || emailOwner.id === visitor.id) {
          updates.email = cleanEmail;
        }
      }
      if (!visitor.phoneNumber && normalizedPhone) {
        const phoneOwner = await this.repo.findByPhoneNumber(normalizedPhone);
        if (!phoneOwner || phoneOwner.id === visitor.id) {
          updates.phoneNumber = normalizedPhone;
        }
      }
      if (Object.keys(updates).length > 0) {
        visitor = await this.repo.update(visitor.id, updates);
      }

      // If visitor already has an open session today, return a clean clock-out candidate
      const existingToday = await attendanceService.getActiveSession(visitor.id);
      if (existingToday) {
        const candidate = await this.buildLookupCandidate(visitor, 'email');
        return {
          alreadyClockedIn: true as const,
          ...candidate,
        };
      }
    } else {
      visitor = await this.repo.create({
        fullName: cleanName,
        email: cleanEmail,
        phoneNumber: normalizedPhone,
        isRegistered: false,
      });
    }

    const attendance = await attendanceService.checkIn(visitor.id, cleanHost);
    const distinctVisitDays = await this.repo.countDistinctVisitDays(visitor.id);

    return {
      alreadyClockedIn: false as const,
      visitor: {
        id: visitor.id,
        fullName: visitor.fullName,
        email: visitor.email,
        maskedPhone: visitor.phoneNumber ? maskPhoneNumber(visitor.phoneNumber) : 'Not provided',
        isRegistered: visitor.isRegistered,
        distinctVisitDays,
        eligibleToRegister:
          distinctVisitDays >= REQUIRED_DISTINCT_DAYS_FOR_REGISTRATION && !visitor.isRegistered,
      },
      attendance: {
        id: attendance.id,
        hostName: attendance.hostName,
        checkIn: attendance.checkIn,
        status: 'CHECKED_IN' as const,
      },
    };
  }

  /**
   * Registers a new visitor via the public portal (email mandatory, phone optional) and immediately creates their initial check-in session (FR-01, FR-04).
   */
  async register(data: RegisterVisitorDto) {
    const cleanName = data.fullName.trim();
    const cleanEmail = data.email?.trim().toLowerCase();
    if (!cleanEmail || !looksLikeEmail(cleanEmail)) {
      throw new BadRequestError('A valid email address is required.');
    }

    const existingByEmail = await this.repo.findByEmail(cleanEmail);
    if (existingByEmail) {
      throw new ConflictError(
        'A visitor with this email address is already registered. Please proceed to returning visitor clock-in.',
      );
    }

    const rawPhone = data.phoneNumber?.trim();
    const normalizedPhone = rawPhone ? normalizePhoneNumber(rawPhone) : null;
    if (normalizedPhone) {
      const existingByPhone = await this.repo.findByPhoneNumber(normalizedPhone);
      if (existingByPhone) {
        throw new ConflictError(
          'A visitor with this phone number is already registered. Please proceed to returning visitor clock-in.',
        );
      }
    }

    const visitor = await this.repo.create({
      fullName: cleanName,
      email: cleanEmail,
      phoneNumber: normalizedPhone,
      isRegistered: false,
    });

    const attendance = await attendanceService.checkIn(visitor.id, data.hostName);

    return {
      visitor: {
        id: visitor.id,
        fullName: visitor.fullName,
        email: visitor.email,
        phoneNumber: visitor.phoneNumber,
      },
      attendance: {
        id: attendance.id,
        hostName: attendance.hostName,
        checkIn: attendance.checkIn,
        status: 'CHECKED_IN',
      },
    };
  }

  private async buildLookupCandidate(
    visitor: {
      id: string;
      fullName: string;
      email?: string | null;
      phoneNumber: string | null;
      isRegistered?: boolean;
    },
    matchedBy: 'email' | 'phone',
  ) {
    const [activeSession, distinctVisitDays] = await Promise.all([
      attendanceService.getActiveSession(visitor.id),
      this.repo.countDistinctVisitDays(visitor.id),
    ]);

    // Privacy: never store plaintext fullName, email, or phoneNumber inside the signed lookupToken.
    const nameDigest = hmacDigest(
      visitor.fullName.trim().toLowerCase(),
      env.JWT_ACCESS_SECRET,
    );

    const lookupToken = signLookupToken(
      {
        visitorId: visitor.id,
        nameDigest,
      },
      env.JWT_ACCESS_SECRET,
      300,
    );

    const checkOutToken = activeSession
      ? signLookupToken(
          {
            visitorId: visitor.id,
            confirmed: true,
            scope: 'CHECK_OUT_ONLY',
          },
          env.JWT_ACCESS_SECRET,
          300,
        )
      : null;

    const checkInToken = !activeSession
      ? signLookupToken(
          {
            visitorId: visitor.id,
            confirmed: true,
            scope: 'CHECK_IN_ONLY',
          },
          env.JWT_ACCESS_SECRET,
          300,
        )
      : null;

    const isRegistered = Boolean(visitor.isRegistered);

    return {
      lookupToken,
      checkInToken,
      checkOutToken,
      matchedBy,
      fullName: visitor.fullName,
      maskedName: maskName(visitor.fullName),
      maskedPhone: visitor.phoneNumber ? maskPhoneNumber(visitor.phoneNumber) : 'Not provided',
      isRegistered,
      distinctVisitDays,
      eligibleToRegister:
        distinctVisitDays >= REQUIRED_DISTINCT_DAYS_FOR_REGISTRATION && !isRegistered,
      hasActiveSession: Boolean(activeSession),
      activeSession: activeSession
        ? {
            id: activeSession.id,
            checkIn: activeSession.checkIn,
          }
        : null,
    };
  }

  /**
   * Looks up returning visitor by email address OR phone number on the public portal.
   */
  async lookup(identifier: string) {
    const { visitor, matchedBy } = await this.findByEmailOrPhone(identifier);
    if (!visitor) {
      throw new NotFoundError(
        matchedBy === 'email'
          ? 'No visitor record found with this email address.'
          : 'No visitor record found with this phone number.',
      );
    }

    return {
      multipleMatches: false as const,
      ...(await this.buildLookupCandidate(visitor, matchedBy)),
    };
  }

  /**
   * Registers an eligible frequent visitor (visited on MORE than 3 different days, i.e. 4+ distinct days)
   * so they unlock their personal Visit History Dashboard.
   */
  async registerForVisitHistory(identifier: string) {
    const { visitor } = await this.findByEmailOrPhone(identifier);
    if (!visitor) {
      throw new NotFoundError('No visitor record found with this email or phone number.');
    }

    const distinctVisitDays = await this.repo.countDistinctVisitDays(visitor.id);
    if (distinctVisitDays < REQUIRED_DISTINCT_DAYS_FOR_REGISTRATION) {
      throw new BadRequestError(
        `You have visited on ${distinctVisitDays} different ${distinctVisitDays === 1 ? 'day' : 'days'} so far. Only visitors who have signed in on more than 3 different days (at least 4 days) can register for the Visit History Dashboard.`,
      );
    }

    if (!visitor.isRegistered) {
      await this.repo.update(visitor.id, { isRegistered: true });
    }

    return this.getPublicVisitHistory(identifier);
  }

  /**
   * Returns a visitor's registration eligibility and (once registered) their full personal Visit History Dashboard.
   * No password required — identified by email or phone number.
   */
  async getPublicVisitHistory(identifier: string, timezone = env.WORKSPACE_TIMEZONE) {
    const { visitor } = await this.findByEmailOrPhone(identifier);
    if (!visitor) {
      throw new NotFoundError('No visitor record found with this email or phone number.');
    }

    const distinctVisitDays = await this.repo.countDistinctVisitDays(visitor.id, timezone);
    const eligible = distinctVisitDays >= REQUIRED_DISTINCT_DAYS_FOR_REGISTRATION;
    const isRegistered = Boolean(visitor.isRegistered);

    if (!isRegistered) {
      return {
        eligible,
        isRegistered: false,
        distinctVisitDays,
        requiredDays: REQUIRED_DISTINCT_DAYS_FOR_REGISTRATION,
        visitor: {
          fullName: visitor.fullName,
          maskedPhone: visitor.phoneNumber ? maskPhoneNumber(visitor.phoneNumber) : 'Not provided',
        },
        stats: null,
        checkOutToken: null,
        history: [],
      };
    }

    const [stats, [history]] = await Promise.all([
      this.repo.getVisitorStats(visitor.id, timezone),
      this.repo.findAttendanceHistoryPaginated(visitor.id, 0, 50),
    ]);

    const checkOutToken = stats.activeSession
      ? signLookupToken(
          {
            visitorId: visitor.id,
            confirmed: true,
            scope: 'CHECK_OUT_ONLY',
          },
          env.JWT_ACCESS_SECRET,
          300,
        )
      : null;

    return {
      eligible: true,
      isRegistered: true,
      distinctVisitDays,
      requiredDays: REQUIRED_DISTINCT_DAYS_FOR_REGISTRATION,
      visitor: {
        fullName: visitor.fullName,
        maskedPhone: visitor.phoneNumber ? maskPhoneNumber(visitor.phoneNumber) : 'Not provided',
        createdAt: visitor.createdAt,
      },
      stats: {
        totalVisits: stats.totalVisits,
        thisWeekVisits: stats.thisWeekVisits,
        thisMonthVisits: stats.thisMonthVisits,
        lastVisitDate: stats.lastVisit ? stats.lastVisit.checkIn : null,
        currentlyCheckedIn: stats.activeSession !== null,
      },
      checkOutToken,
      history: history.map((h) => ({
        id: h.id,
        hostName: h.hostName,
        checkIn: h.checkIn,
        checkOut: h.checkOut,
      })),
    };
  }

  /**
   * Confirms visitor identity by validating confirmation name against the signed token's HMAC digest.
   */
  async confirm(lookupToken: string, confirmationAnswer: string) {
    const payload = verifyLookupToken<{
      visitorId: string;
      nameDigest: string;
    }>(lookupToken, env.JWT_ACCESS_SECRET);

    if (!payload || !payload.visitorId || !payload.nameDigest) {
      throw new BadRequestError('Invalid or expired lookup session. Please search your email or phone number again.');
    }

    const answerDigest = hmacDigest(
      confirmationAnswer.trim().toLowerCase(),
      env.JWT_ACCESS_SECRET,
    );
    const isNameMatch = safeCompare(payload.nameDigest, answerDigest);

    if (!isNameMatch) {
      throw new BadRequestError('Confirmation name does not match the registered record. Please try again.');
    }

    const activeSession = await attendanceService.getActiveSession(payload.visitorId);

    const actionToken = signLookupToken(
      {
        visitorId: payload.visitorId,
        confirmed: true,
      },
      env.JWT_ACCESS_SECRET,
      300,
    );

    return {
      actionToken,
      visitorId: payload.visitorId,
      fullName: confirmationAnswer.trim(),
      hasActiveSession: Boolean(activeSession),
      activeSession: activeSession
        ? {
            id: activeSession.id,
            checkIn: activeSession.checkIn,
          }
        : null,
    };
  }

  /**
   * Staff directory listing with debounced partial search by name/email/phone and session status filter (FR-11).
   */
  async listVisitors(query: Record<string, unknown>) {
    const pagination = parsePagination(query, 10, 100);
    const search = typeof query.search === 'string' ? query.search : undefined;
    const status =
      query.status === 'ACTIVE' || query.status === 'CHECKED_OUT'
        ? (query.status as 'ACTIVE' | 'CHECKED_OUT')
        : undefined;

    const [visitors, total] = await this.repo.findManyPaginated({
      skip: pagination.skip,
      take: pagination.take,
      search,
      status,
    });

    const formatted = visitors.map((v) => {
      const { attendances, ...rest } = v as typeof v & {
        attendances?: Array<{ id: string; checkIn: Date; hostName: string | null }>;
      };
      const activeSession = Array.isArray(attendances) && attendances.length > 0 ? attendances[0] : null;
      return {
        ...rest,
        hasActiveSession: Boolean(activeSession),
        activeSession,
      };
    });

    return createPaginatedResponse(formatted, total, pagination.page, pagination.limit);
  }

  /**
   * Staff visitor profile view with calculated weekly and monthly visit counts (FR-12, FR-13).
   */
  async getVisitorProfile(visitorId: string, timezone = env.WORKSPACE_TIMEZONE) {
    const visitor = await this.repo.findById(visitorId);
    if (!visitor) {
      throw new NotFoundError('Visitor profile not found.');
    }

    const stats = await this.repo.getVisitorStats(visitorId, timezone);

    return {
      visitor: {
        id: visitor.id,
        fullName: visitor.fullName,
        email: visitor.email,
        phoneNumber: visitor.phoneNumber,
        isRegistered: visitor.isRegistered,
        createdAt: visitor.createdAt,
      },
      stats: {
        totalVisits: stats.totalVisits,
        thisWeekVisits: stats.thisWeekVisits,
        thisMonthVisits: stats.thisMonthVisits,
        lastVisitDate: stats.lastVisit ? stats.lastVisit.checkIn : null,
        currentlyCheckedIn: stats.activeSession !== null,
        activeSession: stats.activeSession
          ? {
              id: stats.activeSession.id,
              checkIn: stats.activeSession.checkIn,
            }
          : null,
      },
    };
  }

  /**
   * Staff visitor historical attendance records (FR-12).
   */
  async getVisitorAttendanceHistory(visitorId: string, query: Record<string, unknown>) {
    const visitor = await this.repo.findById(visitorId);
    if (!visitor) {
      throw new NotFoundError('Visitor not found.');
    }

    const pagination = parsePagination(query, 10, 100);
    const [attendances, total] = await this.repo.findAttendanceHistoryPaginated(
      visitorId,
      pagination.skip,
      pagination.take,
    );

    return createPaginatedResponse(attendances, total, pagination.page, pagination.limit);
  }
}

export const visitorsService = new VisitorsService();
