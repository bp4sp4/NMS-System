const nextConfig = {
  // 기본 설정만 사용
  typescript: {
    ignoreBuildErrors: false,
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

  // Turbopack 설정 추가 (Vercel 오류 방지)
  turbopack: {},
};

export default nextConfig;
