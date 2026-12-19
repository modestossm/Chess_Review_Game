import type { ServerConfig } from '../../shared/config.js';
import type { EmailSender } from '../../shared/email/index.js';

export async function sendVerificationEmail(
  emailSender: EmailSender,
  config: ServerConfig,
  user: { email: string; displayName: string },
  rawToken: string,
): Promise<void> {
  const verifyUrl = `${config.APP_ORIGIN.replace(/\/$/, '')}/?verifyEmail=${encodeURIComponent(rawToken)}`;
  await emailSender.send({
    to: user.email,
    subject: 'Verify your Chess Review Game account',
    text: `Hi ${user.displayName},\n\nVerify your email by opening this link:\n${verifyUrl}\n\nThis link expires in 24 hours.`,
  });
}

export async function sendPasswordResetEmail(
  emailSender: EmailSender,
  config: ServerConfig,
  user: { email: string; displayName: string },
  rawToken: string,
): Promise<void> {
  const resetUrl = `${config.APP_ORIGIN.replace(/\/$/, '')}/?resetPassword=${encodeURIComponent(rawToken)}`;
  await emailSender.send({
    to: user.email,
    subject: 'Reset your Chess Review Game password',
    text: `Hi ${user.displayName},\n\nReset your password by opening this link:\n${resetUrl}\n\nThis link expires in 1 hour.`,
  });
}
