import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 기본 설정만 유지
  typescript: {
    ignoreBuildErrors: false,
  },
  eslint: {
    ignoreDuringBuilds: false,
  },
  // Turbopack 비활성화 (안정성 우선)
  experimental: {
    typedRoutes: false,
  },
  // 최소한의 설정만 사용
  poweredByHeader: false,
  compress: true,
  // 메모리 사용량 최소화
  webpack: (config, { isServer }) => {
    if (isServer) {
      // 서버 사이드에서 불필요한 모듈들 제외
      config.externals = config.externals || [];
      config.externals.push({
        'puppeteer': 'commonjs puppeteer',
        'puppeteer-core': 'commonjs puppeteer-core',
        'canvas': 'commonjs canvas',
        'sharp': 'commonjs sharp',
      });
    }
    
    return config;
  },
};

export default nextConfig;
