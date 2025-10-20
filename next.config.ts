import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: false,
  },
  eslint: {
    ignoreDuringBuilds: false,
  },
  experimental: {
    typedRoutes: false,
  },
  turbopack: {
    root: process.cwd(),
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      // Puppeteer 관련 모듈들을 번들에서 제외
      config.externals = config.externals || [];
      config.externals.push({
        puppeteer: 'commonjs puppeteer',
        'puppeteer-core': 'commonjs puppeteer-core',
      });
    }
    return config;
  },
};

export default nextConfig;
