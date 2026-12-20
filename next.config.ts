import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: { position: "bottom-right" },
  experimental: {
    authInterrupts: true,
    useTypeScriptCli: false,
    serverActions: { bodySizeLimit: "12mb" },
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
};

export default nextConfig;
