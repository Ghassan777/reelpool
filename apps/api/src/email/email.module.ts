import { Global, Module } from '@nestjs/common';
import { EMAIL_SENDER } from './email.sender.js';
import { LogEmailSender } from './log-email.sender.js';

@Global()
@Module({
  // Only `log` exists today (config enforces it is not used in production).
  providers: [{ provide: EMAIL_SENDER, useClass: LogEmailSender }],
  exports: [EMAIL_SENDER],
})
export class EmailModule {}
