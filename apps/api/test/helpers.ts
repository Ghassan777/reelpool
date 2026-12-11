/** Fixed secrets for tests only. */
export const TEST_SECRETS = {
  SESSION_SECRET: 'test-session-secret-at-least-32-chars',
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
};
