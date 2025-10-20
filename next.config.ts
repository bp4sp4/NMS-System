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
  // 빌드 최적화 설정
  output: 'standalone',
  poweredByHeader: false,
  compress: true,
  webpack: (config, { isServer }) => {
    if (isServer) {
      // Puppeteer 관련 모듈들을 번들에서 제외
      config.externals = config.externals || [];
      config.externals.push({
        puppeteer: 'commonjs puppeteer',
        'puppeteer-core': 'commonjs puppeteer-core',
      });
    }
    
    // 빌드 성능 최적화
    config.optimization = {
      ...config.optimization,
      splitChunks: {
        chunks: 'all',
        cacheGroups: {
          vendor: {
            test: /[\\/]node_modules[\\/]/,
            name: 'vendors',
            chunks: 'all',
          },
        },
      },
    };
    
    return config;
  },
};

export default nextConfig;
