import type { EmailMessage, EmailSender } from './types.js';

export class ConsoleEmailSender implements EmailSender {
  readonly sentMessages: EmailMessage[] = [];
  private readonly logToConsole: boolean;

  constructor(options?: { logToConsole?: boolean }) {
    this.logToConsole = options?.logToConsole ?? true;
  }

  async send(message: EmailMessage): Promise<void> {
    this.sentMessages.push(message);
    if (this.logToConsole) {
      console.info(
        `[EmailSender:console] to=${message.to} subject="${message.subject}"\n${message.text}`,
      );
    }
  }
}
