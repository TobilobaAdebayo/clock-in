import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/shared/db/prisma.js';
import { visitorsRepository } from '../../src/modules/visitors/visitors.repository.js';
import { attendanceRepository } from '../../src/modules/attendance/attendance.repository.js';
import { emailService } from '../../src/shared/services/email.service.js';
import { processClockOutReminders } from '../../src/modules/attendance/reminder.scheduler.js';

describe('Public Arrival Clock-In, >3-Day Visit History Dashboard & 30-Minute Email Reminders', () => {
  const app = createApp();

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) => {
      if (typeof cb === 'function') return cb(prisma);
      return cb;
    });
  });

  it('clocks in a visitor via public portal with hostName + fullName + mandatory email (phone optional)', async () => {
    const createdVisitor = {
      id: 'vis-portal-1',
      fullName: 'Chidi Obi',
      email: 'chidi@example.com',
      phoneNumber: null,
      isRegistered: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const createdAttendance = {
      id: 'att-portal-1',
      visitorId: createdVisitor.id,
      hostName: 'Programs Team',
      checkIn: new Date(),
      checkOut: null,
      reminderSentAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    vi.spyOn(visitorsRepository, 'findByEmail').mockResolvedValue(null);
    vi.spyOn(visitorsRepository, 'create').mockResolvedValue(createdVisitor);
    vi.spyOn(visitorsRepository, 'countDistinctVisitDays').mockResolvedValue(1);
    vi.spyOn(attendanceRepository, 'findActiveByVisitorId').mockResolvedValue(null);
    vi.spyOn(attendanceRepository, 'create').mockResolvedValue(createdAttendance);

    const res = await request(app)
      .post('/api/v1/public/visitors/clock-in')
      .send({
        hostName: 'Programs Team',
        fullName: 'Chidi Obi',
        email: 'chidi@example.com',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.alreadyClockedIn).toBe(false);
    expect(res.body.data.visitor.fullName).toBe('Chidi Obi');
    expect(res.body.data.visitor.distinctVisitDays).toBe(1);
    expect(res.body.data.visitor.eligibleToRegister).toBe(false);
    expect(res.body.data.attendance.hostName).toBe('Programs Team');
  });

  it('blocks Visit History registration until visitor has signed in on more than 3 different days (4+ days), then unlocks dashboard by email without password', async () => {
    const visitor = {
      id: 'vis-freq-1',
      fullName: 'Amina Bello',
      email: 'amina@example.com',
      phoneNumber: '+2348091234567',
      isRegistered: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    vi.spyOn(visitorsRepository, 'findByEmail').mockImplementation(async () => ({ ...visitor }));
    vi.spyOn(visitorsRepository, 'update').mockImplementation(async (_id, data: any) => {
      visitor.isRegistered = Boolean(data.isRegistered);
      return { ...visitor };
    });

    // Only 3 different days -> NOT eligible yet
    vi.spyOn(visitorsRepository, 'countDistinctVisitDays').mockResolvedValueOnce(3);
    const blockedRes = await request(app)
      .post('/api/v1/public/visitors/register-dashboard')
      .send({ identifier: 'amina@example.com' });

    expect(blockedRes.status).toBe(400);
    expect(blockedRes.body.error.message).toContain('more than 3 different days');

    // 4 different days -> Eligible! Register and open Visit History Dashboard
    vi.spyOn(visitorsRepository, 'countDistinctVisitDays').mockResolvedValue(4);
    vi.spyOn(visitorsRepository, 'getVisitorStats').mockResolvedValue({
      totalVisits: 5,
      thisWeekVisits: 2,
      thisMonthVisits: 5,
      lastVisit: null,
      activeSession: null,
    });
    vi.spyOn(visitorsRepository, 'findAttendanceHistoryPaginated').mockResolvedValue([
      [
        {
          id: 'att-h-1',
          visitorId: visitor.id,
          hostName: 'Mr. Tunde',
          checkIn: new Date(),
          checkOut: new Date(),
          reminderSentAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      1,
    ]);

    const registerRes = await request(app)
      .post('/api/v1/public/visitors/register-dashboard')
      .send({ identifier: 'amina@example.com' });

    expect(registerRes.status).toBe(200);
    expect(registerRes.body.data.isRegistered).toBe(true);
    expect(registerRes.body.data.distinctVisitDays).toBe(4);
    expect(registerRes.body.data.visitor.fullName).toBe('Amina Bello');
    expect(registerRes.body.data.visitor.maskedPhone).toContain('****');
    expect(registerRes.body.data.history).toHaveLength(1);
  });

  it('sends a 30-minute clock-out reminder email once for open sessions older than 30 minutes', async () => {
    const now = new Date();
    const fortyMinutesAgo = new Date(now.getTime() - 40 * 60 * 1000);

    vi.spyOn(prisma.attendance, 'findMany').mockResolvedValue([
      {
        id: 'att-remind-1',
        visitorId: 'vis-remind-1',
        hostName: 'Co-working',
        checkIn: fortyMinutesAgo,
        checkOut: null,
        reminderSentAt: null,
        createdAt: fortyMinutesAgo,
        updatedAt: fortyMinutesAgo,
        visitor: {
          id: 'vis-remind-1',
          fullName: 'Tunde Bakare',
          email: 'tunde@example.com',
        },
      } as any,
    ]);

    const sendSpy = vi
      .spyOn(emailService, 'sendClockOutReminder')
      .mockResolvedValue({ delivered: true, mode: 'smtp' });
    const updateSpy = vi
      .spyOn(prisma.attendance, 'update')
      .mockResolvedValue({} as any);

    const sent = await processClockOutReminders(now);

    expect(sent).toBe(1);
    expect(sendSpy).toHaveBeenCalledTimes(1);
    const emailPayload = sendSpy.mock.calls[0][0];
    expect(emailPayload.to).toBe('tunde@example.com');
    expect(emailPayload.visitorName).toBe('Tunde Bakare');
    expect(emailPayload.checkOutToken).toBeTruthy();
    expect(updateSpy).toHaveBeenCalledWith({
      where: { id: 'att-remind-1' },
      data: { reminderSentAt: now },
    });

    // Clicking the email link posts that checkOutToken directly and clocks out with zero extra input
    const closedAttendance = {
      id: 'att-remind-1',
      visitorId: 'vis-remind-1',
      hostName: 'Co-working',
      checkIn: fortyMinutesAgo,
      checkOut: now,
      reminderSentAt: now,
      createdAt: fortyMinutesAgo,
      updatedAt: now,
    };
    vi.spyOn(attendanceRepository, 'findActiveByVisitorId').mockResolvedValue({
      ...closedAttendance,
      checkOut: null,
    });
    vi.spyOn(attendanceRepository, 'closeSession').mockResolvedValue(closedAttendance);

    const directClockOutRes = await request(app)
      .post('/api/v1/public/attendance/check-out')
      .send({ actionToken: emailPayload.checkOutToken });

    expect(directClockOutRes.status).toBe(200);
    expect(directClockOutRes.body.data.status).toBe('CHECKED_OUT');
  });
});
