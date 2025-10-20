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
};

export default nextConfig;
