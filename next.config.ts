import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The records list used to live at /showcauses; keep old bookmarks and shared links working.
  async redirects() {
    return [
      {
        source: "/showcauses/:path*",
        destination: "/records/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
