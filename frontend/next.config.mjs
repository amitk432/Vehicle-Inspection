const API = process.env.VI_API_URL || "http://127.0.0.1:8088";

/** @type {import('next').NextConfig} */
export default {
  output: "standalone",
  poweredByHeader: false,
  // Same-origin proxy: session cookie + CSRF stay first-party, API never exposed directly.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API}/api/:path*` }];
  },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "same-origin" },
      { key: "X-Content-Type-Options", value: "nosniff" },
    ] }];
  },
  // Model discovery and large batches outlive the 30 s default proxy timeout.
  experimental: { proxyClientMaxBodySize: "2gb", proxyTimeout: 300_000 },
};
