import { Visitor, Prisma, Attendance } from '@prisma/client';
import { prisma } from '../../shared/db/prisma.js';
import {
  formatDateInTimezone,
  getDayBounds,
  getWeekBounds,
  getMonthBounds,
} from '../../shared/utils/time.js';
import { env } from '../../config/env.js';

export class VisitorsRepository {
  async findByPhoneNumber(
    phoneNumber: string,
    tx: Prisma.TransactionClient = prisma,
  ): Promise<Visitor | null> {
    return tx.visitor.findUnique({
      where: { phoneNumber },
    });
  }

  async findByEmail(
    email: string,
    tx: Prisma.TransactionClient = prisma,
  ): Promise<Visitor | null> {
    return tx.visitor.findUnique({
      where: { email: email.trim().toLowerCase() },
    });
  }

  async findByFullName(
    fullName: string,
    tx: Prisma.TransactionClient = prisma,
  ): Promise<Visitor[]> {
    return tx.visitor.findMany({
      where: {
        fullName: {
          equals: fullName.trim(),
          mode: 'insensitive',
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findById(id: string, tx: Prisma.TransactionClient = prisma): Promise<Visitor | null> {
    return tx.visitor.findUnique({
      where: { id },
    });
  }

  async create(
    data: {
      fullName: string;
      email?: string | null;
      phoneNumber?: string | null;
      isRegistered?: boolean;
    },
    tx: Prisma.TransactionClient = prisma,
  ): Promise<Visitor> {
    return tx.visitor.create({
      data: {
        fullName: data.fullName,
        email: data.email ? data.email.trim().toLowerCase() : null,
        phoneNumber: data.phoneNumber ?? null,
        isRegistered: data.isRegistered ?? false,
      },
    });
  }

  async update(
    id: string,
    data: Prisma.VisitorUpdateInput,
    tx: Prisma.TransactionClient = prisma,
  ): Promise<Visitor> {
    return tx.visitor.update({
      where: { id },
      data,
    });
  }

  /**
   * Counts how many distinct calendar days (in the workspace timezone) a visitor has signed in.
   */
  async countDistinctVisitDays(
    visitorId: string,
    timezone: string = env.WORKSPACE_TIMEZONE,
    tx: Prisma.TransactionClient = prisma,
  ): Promise<number> {
    const rows = await tx.attendance.findMany({
      where: { visitorId },
      select: { checkIn: true },
    });

    const uniqueDays = new Set<string>();
    for (const row of rows) {
      uniqueDays.add(formatDateInTimezone(row.checkIn, timezone));
    }
    return uniqueDays.size;
  }

  /**
   * Paginated directory search matching partial name, email, or phone number,
   * with optional active-session status filter (FR-11).
   */
  async findManyPaginated(params: {
    skip: number;
    take: number;
    search?: string;
    status?: 'ACTIVE' | 'CHECKED_OUT';
  }): Promise<[Visitor[], number]> {
    const { skip, take, search, status } = params;

    const where: Prisma.VisitorWhereInput = {};

    if (search && search.trim()) {
      const cleanSearch = search.trim();
      where.OR = [
        {
          fullName: {
            contains: cleanSearch,
            mode: 'insensitive',
          },
        },
        {
          email: {
            contains: cleanSearch,
            mode: 'insensitive',
          },
        },
        {
          phoneNumber: {
            contains: cleanSearch,
          },
        },
      ];
    }

    const { startOfDay } = getDayBounds(new Date(), env.WORKSPACE_TIMEZONE);

    if (status === 'ACTIVE') {
      where.attendances = {
        some: {
          checkOut: null,
          checkIn: { gte: startOfDay },
        },
      };
    } else if (status === 'CHECKED_OUT') {
      where.attendances = {
        none: {
          checkOut: null,
          checkIn: { gte: startOfDay },
        },
      };
    }

    return prisma.$transaction([
      prisma.visitor.findMany({
        where,
        skip,
        take,
        orderBy: {
          fullName: 'asc',
        },
        include: {
          attendances: {
            where: {
              checkOut: null,
              checkIn: { gte: startOfDay },
            },
            select: {
              id: true,
              checkIn: true,
              hostName: true,
            },
            orderBy: { checkIn: 'desc' },
            take: 1,
          },
        },
      }),
      prisma.visitor.count({ where }),
    ]);
  }

  /**
   * Retrieves visit counts and current session status for a visitor profile (FR-12, FR-13).
   */
  async getVisitorStats(
    visitorId: string,
    timezone: string,
  ): Promise<{
    totalVisits: number;
    thisWeekVisits: number;
    thisMonthVisits: number;
    lastVisit: Attendance | null;
    activeSession: Attendance | null;
  }> {
    const today = getDayBounds(new Date(), timezone);
    const week = getWeekBounds(new Date(), timezone);
    const month = getMonthBounds(new Date(), timezone);

    const [totalVisits, thisWeekVisits, thisMonthVisits, lastVisit, activeSession] =
      await Promise.all([
        prisma.attendance.count({
          where: { visitorId },
        }),
        prisma.attendance.count({
          where: {
            visitorId,
            checkIn: {
              gte: week.startOfWeek,
              lte: week.endOfWeek,
            },
          },
        }),
        prisma.attendance.count({
          where: {
            visitorId,
            checkIn: {
              gte: month.startOfMonth,
              lte: month.endOfMonth,
            },
          },
        }),
        prisma.attendance.findFirst({
          where: { visitorId },
          orderBy: { checkIn: 'desc' },
        }),
        prisma.attendance.findFirst({
          where: {
            visitorId,
            checkOut: null,
            checkIn: {
              gte: today.startOfDay,
            },
          },
        }),
      ]);

    return {
      totalVisits,
      thisWeekVisits,
      thisMonthVisits,
      lastVisit,
      activeSession,
    };
  }

  /**
   * Retrieves paginated attendance history for an individual visitor (FR-12).
   */
  async findAttendanceHistoryPaginated(
    visitorId: string,
    skip: number,
    take: number,
  ): Promise<[Attendance[], number]> {
    return prisma.$transaction([
      prisma.attendance.findMany({
        where: { visitorId },
        skip,
        take,
        orderBy: { checkIn: 'desc' },
      }),
      prisma.attendance.count({
        where: { visitorId },
      }),
    ]);
  }
}

export const visitorsRepository = new VisitorsRepository();
