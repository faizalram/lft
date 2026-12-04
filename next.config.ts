import type { NextConfig } from "next";

// The pose library sends anonymous usage pings to Google by default. Only allow the app itself
// and the pose model download, so nothing about your lifts leaves the phone except what LFT sends.
const csp = "connect-src 'self' blob: data: https://storage.googleapis.com";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
