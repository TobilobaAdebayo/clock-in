import { prisma } from '../../shared/db/prisma.js';
import { getDayBounds } from '../../shared/utils/time.js';
import { signLookupToken } from '../../shared/utils/crypto.js';
import { env } from '../../config/env.js';
import { emailService } from '../../shared/services/email.service.js';

const REMINDER_AFTER_MINUTES = 30;
const REMINDER_DELAY_MS = REMINDER_AFTER_MINUTES * 60 * 1000;
const POLL_INTERVAL_MS = 60_000;
const EMAIL_CHECKOUT_TOKEN_TTL_SECONDS = 24 * 60 * 60; // Valid all day for 1-click email clock-out

const warnedUnconfiguredSessions = new Set<string>();
const inFlightSessionIds = new Set<string>();
let isSweepRunning = false;
let lastSweepAt = 0;

/**
 * Finds open attendance sessions from today where the visitor clocked in >= 30 minutes ago,
 * has an email address on file, and hasn't been sent a reminder for this session yet.
 * Sends the reminder email and marks reminderSentAt only when actually delivered via SMTP.
 */
export async function processClockOutReminders(now = new Date()): Promise<number> {
  if (isSweepRunning) return 0;
  isSweepRunning = true;
  lastSweepAt = Date.now();

  try {
    const { startOfDay } = getDayBounds(now, env.WORKSPACE_TIMEZONE);
    const cutoff = new Date(now.getTime() - REMINDER_DELAY_MS);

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
      if (!email || inFlightSessionIds.has(session.id)) continue;

      inFlightSessionIds.add(session.id);

      const checkInTimeLabel = new Intl.DateTimeFormat('en-NG', {
        timeZone: env.WORKSPACE_TIMEZONE,
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).format(session.checkIn);

      try {
        const checkOutToken = signLookupToken(
          {
            visitorId: session.visitor.id,
            confirmed: true,
            scope: 'CHECK_OUT_ONLY',
          },
          env.JWT_ACCESS_SECRET,
          EMAIL_CHECKOUT_TOKEN_TTL_SECONDS,
        );

        const result = await emailService.sendClockOutReminder({
          to: email,
          visitorName: session.visitor.fullName,
          checkInTimeLabel,
          checkOutToken,
        });

        if (!result.delivered) {
          if (!warnedUnconfiguredSessions.has(session.id)) {
            warnedUnconfiguredSessions.add(session.id);
          }
          continue;
        }

        await prisma.attendance.update({
          where: { id: session.id },
          data: { reminderSentAt: now },
        });

        warnedUnconfiguredSessions.delete(session.id);
        sentCount += 1;

        if (env.NODE_ENV !== 'test') {
          console.info(
            `[ClockOutReminder] Sent 30-minute clock-out reminder to ${email} (attendance ${session.id})`,
          );
        }
      } catch (err) {
        console.error(`Failed to send 30-min clock-out reminder for attendance ${session.id}:`, err);
      } finally {
        inFlightSessionIds.delete(session.id);
      }
    }

    return sentCount;
  } finally {
    isSweepRunning = false;
  }
}

/**
 * Schedules a direct 30-minute timer right when a visitor clocks in, so the reminder
 * fires promptly at the 30-minute mark while the server process is running.
 */
export function scheduleClockOutReminderCheck(): void {
  if (env.NODE_ENV === 'test') return;

  const timer = setTimeout(() => {
    processClockOutReminders().catch((err) => {
      console.error('Scheduled 30-minute clock-out reminder error:', err);
    });
  }, REMINDER_DELAY_MS + 2_000);
  timer.unref?.();
}

/**
 * Throttled, non-blocking trigger called on incoming HTTP traffic (/health and API calls)
 * so that if a cloud host slept and woke up after 30+ minutes, overdue reminders still fire immediately.
 */
export function triggerClockOutRemindersIfDue(): void {
  if (env.NODE_ENV === 'test') return;
  if (isSweepRunning) return;
  if (Date.now() - lastSweepAt < POLL_INTERVAL_MS) return;

  processClockOutReminders().catch((err) => {
    console.error('Request-triggered clock-out reminder error:', err);
  });
}

export function startClockOutReminderJob(): NodeJS.Timeout | null {
  if (env.NODE_ENV === 'test') return null;

  console.info(
    `[ClockOutReminder] Scheduler active (threshold=${REMINDER_AFTER_MINUTES}m, poll=${POLL_INTERVAL_MS / 1000}s, smtp=${emailService.isConfigured() ? `${env.SMTP_HOST}:${env.SMTP_PORT}` : 'NOT CONFIGURED'})`,
  );

  const runTick = () => {
    processClockOutReminders().catch((err) => {
      console.error('Clock-out reminder scheduler error:', err);
    });
  };

  // Run an initial sweep 5 seconds after server startup, then every 60 seconds
  const initialTimer = setTimeout(runTick, 5_000);
  initialTimer.unref?.();

  const interval = setInterval(runTick, POLL_INTERVAL_MS);
  interval.unref?.();
  return interval;
}
