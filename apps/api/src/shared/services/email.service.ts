import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';

export interface ClockOutReminderEmailParams {
  to: string;
  visitorName: string;
  checkInTimeLabel: string;
  checkOutToken?: string;
}

export type EmailDeliveryMode = 'brevo' | 'resend' | 'smtp' | 'console';

function parseFromHeader(rawFrom: string, fallbackName: string): { name: string; email: string } {
  const trimmed = rawFrom.trim().replace(/^["']|["']$/g, '');
  const match = trimmed.match(/^(.*)<([^>]+)>$/);
  if (match) {
    const name = match[1].trim().replace(/^["']|["']$/g, '') || fallbackName;
    const email = match[2].trim();
    return { name, email };
  }
  return { name: fallbackName, email: trimmed };
}

class EmailService {
  private hasSmtp(): boolean {
    return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
  }

  isConfigured(): boolean {
    return Boolean(env.BREVO_API_KEY || env.RESEND_API_KEY || this.hasSmtp());
  }

  getProviderLabel(): string {
    if (env.BREVO_API_KEY) return 'brevo-https';
    if (env.RESEND_API_KEY) return 'resend-https';
    if (this.hasSmtp()) return `${env.SMTP_HOST}:${env.SMTP_PORT}`;
    return 'NOT CONFIGURED';
  }

  private getTransporter() {
    if (!this.hasSmtp()) {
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

  async sendClockOutReminder(params: ClockOutReminderEmailParams): Promise<{ delivered: boolean; mode: EmailDeliveryMode }> {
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

    // 1. Brevo Transactional HTTPS API (port 443 — works on Render Free & all cloud hosts)
    if (env.BREVO_API_KEY) {
      const sender = parseFromHeader(env.SMTP_FROM, env.WORKSPACE_NAME);
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': env.BREVO_API_KEY,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender,
          to: [{ email: params.to, name: params.visitorName }],
          subject,
          htmlContent: html,
          textContent: text,
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => '');
        throw new Error(`Brevo API error (${response.status}): ${errorBody}`);
      }

      return { delivered: true, mode: 'brevo' };
    }

    // 2. Resend HTTPS API (port 443)
    if (env.RESEND_API_KEY) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          from: env.SMTP_FROM,
          to: [params.to],
          subject,
          html,
          text,
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => '');
        throw new Error(`Resend API error (${response.status}): ${errorBody}`);
      }

      return { delivered: true, mode: 'resend' };
    }

    // 3. Standard SMTP fallback (local dev or hosts that allow outbound port 587)
    const transporter = this.getTransporter();
    if (!transporter) {
      if (env.NODE_ENV !== 'test') {
        console.warn(
          `[EmailService] No email provider configured (set BREVO_API_KEY, RESEND_API_KEY, or SMTP_*). Real email was NOT sent to ${params.to}.`,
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
