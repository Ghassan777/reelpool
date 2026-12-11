import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

// Next 16 "proxy" (formerly middleware): sends / to /en or /ar based on cookie and Accept-Language.
export default createMiddleware(routing);

export const config = {
  matcher: ['/((?!_next|_vercel|.*\\..*).*)'],
};
