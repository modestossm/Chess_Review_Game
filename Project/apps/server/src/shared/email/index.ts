import type { ServerConfig } from '../config.js';
import { ConsoleEmailSender } from './consoleEmailSender.js';
import { ResendEmailSender } from './resendEmailSender.js';
import { SmtpEmailSender } from './smtpEmailSender.js';
import type { EmailSender } from './types.js';

export type { EmailMessage, EmailSender } from './types.js';
export { ConsoleEmailSender } from './consoleEmailSender.js';
export { ResendEmailSender } from './resendEmailSender.js';
export { SmtpEmailSender } from './smtpEmailSender.js';

export function createEmailSender(config: ServerConfig): EmailSender {
  if (config.EMAIL_PROVIDER === 'resend') {
    if (!config.RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY is required when EMAIL_PROVIDER=resend');
    }
    return new ResendEmailSender(config.RESEND_API_KEY, config.EMAIL_FROM);
  }

  if (config.EMAIL_PROVIDER === 'smtp') {
    if (!config.SMTP_HOST) {
      throw new Error('SMTP_HOST is required when EMAIL_PROVIDER=smtp');
    }
    return new SmtpEmailSender({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT ?? 587,
      user: config.SMTP_USER,
      pass: config.SMTP_PASS,
      from: config.EMAIL_FROM,
    });
  }

  return new ConsoleEmailSender({ logToConsole: config.NODE_ENV !== 'test' });
}
