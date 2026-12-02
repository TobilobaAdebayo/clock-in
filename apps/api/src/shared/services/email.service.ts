import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';

export interface ClockOutReminderEmailParams {
  to: string;
  visitorName: string;
  checkInTimeLabel: string;
  checkOutToken?: string;
}

class EmailService {
  isConfigured(): boolean {
    return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
  }

  private getTransporter() {
    if (!this.isConfigured()) {
      return null;
    }

    return nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }

  async sendClockOutReminder(params: ClockOutReminderEmailParams): Promise<{ delivered: boolean; mode: 'smtp' | 'console' }> {
    const baseUrl = env.APP_PUBLIC_URL.replace(/\/$/, '');
    const clockOutUrl = params.checkOutToken
      ? `${baseUrl}/check-in?mode=clock-out&token=${encodeURIComponent(params.checkOutToken)}`
      : `${baseUrl}/check-in?mode=clock-out`;
    const subject = `Clock-Out Reminder — ${env.WORKSPACE_NAME}`;
    const text = [
      `Hello ${params.visitorName},`,
      '',
      'Still not done visiting? Do not forget to clock out for today.',
      '',
      `You clocked in at ${params.checkInTimeLabel} at ${env.WORKSPACE_NAME}.`,
      `When you are ready to leave, clock out here: ${clockOutUrl}`,
      '',
      `— ${env.WORKSPACE_NAME}`,
    ].join('\n');

    const html = `
      <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #111827;">
        <div style="background: #34526E; color: #ffffff; padding: 16px 20px; border-radius: 12px 12px 0 0; font-weight: 700; font-size: 15px;">
          ${env.WORKSPACE_NAME}
        </div>
        <div style="background: #ffffff; border: 1px solid #E6ECF2; border-top: none; border-radius: 0 0 12px 12px; padding: 24px;">
          <p style="margin: 0 0 12px; font-size: 15px;">Hello <strong>${params.visitorName}</strong>,</p>
          <p style="margin: 0 0 16px; font-size: 16px; font-weight: 600; color: #1E3A54;">
            Still not done visiting, do not forget to clock out for today.
          </p>
          <p style="margin: 0 0 20px; font-size: 14px; color: #475569;">
            You clocked in at <strong>${params.checkInTimeLabel}</strong>. Whenever you finish your visit, please tap the button below to clock out.
          </p>
          <a href="${clockOutUrl}" style="display: inline-block; background: #D97706; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 22px; border-radius: 8px;">
            Clock Out Now
          </a>
        </div>
      </div>
    `;

    const transporter = this.getTransporter();
    if (!transporter) {
      if (env.NODE_ENV !== 'test') {
        console.warn(
          `[EmailService] SMTP credentials (SMTP_HOST, SMTP_USER, SMTP_PASS) are not configured — real email was NOT sent to ${params.to}. Add SMTP settings to apps/api/.env to send live emails.`,
        );
      }
      return { delivered: false, mode: 'console' };
    }

    await transporter.sendMail({
      from: env.SMTP_FROM,
      to: params.to,
      subject,
      text,
      html,
    });

    return { delivered: true, mode: 'smtp' };
  }
}

export const emailService = new EmailService();
