export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

/** Port for outgoing email. Adapters: `log` (development). A real provider is not integrated yet. */
export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

export const EMAIL_SENDER = Symbol('EMAIL_SENDER');
