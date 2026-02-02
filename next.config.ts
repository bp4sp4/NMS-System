import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 기본 설정만 사용
  typescript: {
    ignoreBuildErrors: false,
  },
  eslint: {
    ignoreDuringBuilds: false,
  },
  poweredByHeader: false,
  compress: true,
  async headers() {
    return [
      {
        source: '/api/notifications',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Access-Control-Allow-Methods', value: 'GET, OPTIONS' },
          { key: 'Access-Control-Allow-Headers', value: 'Content-Type' },
        ],
      },
    ];
  },
  webpack: (config, { isServer }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const webpack = require('webpack');
    
    // 서버 사이드에서만 react-pdf와 pdfjs-dist 제외
    if (isServer) {
      config.externals = config.externals || [];
      config.externals.push({
        'react-pdf': 'commonjs react-pdf',
        'pdfjs-dist': 'commonjs pdfjs-dist',
      });
    }
    
    // 클라이언트와 서버 모두에서 react-pdf와 pdfjs-dist를 IgnorePlugin으로 제외
    // (public 폴더의 파일을 직접 사용하므로 webpack이 처리하지 않음)
    config.plugins = config.plugins || [];
    config.plugins.push(
      new webpack.IgnorePlugin({
        resourceRegExp: /^react-pdf$/,
      }),
      new webpack.IgnorePlugin({
        resourceRegExp: /^pdfjs-dist$/,
      })
    );
    
    // fallback 설정
    config.resolve.fallback = {
      ...config.resolve.fallback,
      canvas: false,
      fs: false,
    };
    
    return config;
  },
};

export default nextConfig;

  // Turbopack 설정 추가 (Vercel 오류 방지)
  turbopack: {},
};

export default nextConfig;
