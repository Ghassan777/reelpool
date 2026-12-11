import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { fileURLToPath } from 'node:url';

// One .env for the whole repo, at the root.
loadEnvConfig(fileURLToPath(new URL('../..', import.meta.url)));

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@reelpool/contracts'],
};

export default createNextIntlPlugin('./src/i18n/request.ts')(nextConfig);
