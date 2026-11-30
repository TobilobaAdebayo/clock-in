import { prisma } from '../../shared/db/prisma.js';
import { getDayBounds } from '../../shared/utils/time.js';
import { env } from '../../config/env.js';
import { emailService } from '../../shared/services/email.service.js';

const REMINDER_AFTER_MINUTES = 30;
const POLL_INTERVAL_MS = 60_000;

/**
 * Finds open attendance sessions from today where the visitor clocked in >= 30 minutes ago,
 * has an email address on file, and hasn't been sent a reminder for this session yet.
 * Sends the reminder email and marks reminderSentAt so each session is alerted once.
 */
export async function processClockOutReminders(now = new Date()): Promise<number> {
  const { startOfDay } = getDayBounds(now, env.WORKSPACE_TIMEZONE);
  const cutoff = new Date(now.getTime() - REMINDER_AFTER_MINUTES * 60 * 1000);

  const overdueSessions = await prisma.attendance.findMany({
    where: {
      checkOut: null,
      reminderSentAt: null,
      checkIn: {
        gte: startOfDay,
        lte: cutoff,
      },
      visitor: {
        email: { not: null },
      },
    },
    include: {
      visitor: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
    },
  });

  let sentCount = 0;

  for (const session of overdueSessions) {
    const email = session.visitor?.email;
    if (!email) continue;

    const checkInTimeLabel = new Intl.DateTimeFormat('en-NG', {
      timeZone: env.WORKSPACE_TIMEZONE,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(session.checkIn);

    try {
      await emailService.sendClockOutReminder({
        to: email,
        visitorName: session.visitor.fullName,
        checkInTimeLabel,
      });

      await prisma.attendance.update({
        where: { id: session.id },
        data: { reminderSentAt: now },
      });

      sentCount += 1;
    } catch (err) {
      console.error(`Failed to send 30-min clock-out reminder for attendance ${session.id}:`, err);
    }
  }

  return sentCount;
}

export function startClockOutReminderJob(): NodeJS.Timeout | null {
  if (env.NODE_ENV === 'test') return null;

  const runTick = () => {
    processClockOutReminders().catch((err) => {
      console.error('Clock-out reminder scheduler error:', err);
    });
  };

  // Run an initial check shortly after startup, then every 60 seconds
  const initialTimer = setTimeout(runTick, 15_000);
  initialTimer.unref?.();

  const interval = setInterval(runTick, POLL_INTERVAL_MS);
  interval.unref?.();
  return interval;
}
