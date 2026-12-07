import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { loadConfig } from '../common/env';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailSendResult {
  accepted: boolean;
  providerResponse: string;
}

@Injectable()
export class EmailAdapter {
  private readonly logger = new Logger(EmailAdapter.name);
  private readonly config = loadConfig();
  public readonly outbox: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (this.config.emailDriver === 'smtp' && process.env.SMTP_HOST) {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        auth: process.env.SMTP_USER
          ? {
              user: process.env.SMTP_USER,
              pass: process.env.SMTP_PASS || '',
            }
          : undefined,
      });

      const info = await transporter.sendMail({
        from: this.config.emailFrom,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });

      return {
        accepted: true,
        providerResponse: `smtp:${info.messageId}`,
      };
    }

    this.outbox.push(message);
    if (this.outbox.length > 500) {
      this.outbox.shift();
    }
    this.logger.log(`[EmailOutbox] to=${message.to} subject="${message.subject}"`);
    return {
      accepted: true,
      providerResponse: 'outbox:recorded',
    };
  }
}
