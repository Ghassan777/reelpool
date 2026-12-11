import { Logger } from '@nestjs/common';
import type { EmailMessage, EmailSender } from './email.sender.js';

/**
 * Development adapter: prints the email (including any link in it) to the API log.
 * Config refuses this adapter in production.
 */
export class LogEmailSender implements EmailSender {
  private readonly logger = new Logger('Email');

  async send(message: EmailMessage): Promise<void> {
    this.logger.log(`To: ${message.to}\nSubject: ${message.subject}\n\n${message.text}`);
  }
}
