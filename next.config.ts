import type { NextConfig } from "next";

const PDF_FONTS = ["./assets/pdf-fonts/*.ttf"];

const nextConfig: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ["pdfkit"],
  outputFileTracingIncludes: {
    "/api/contracts/**": PDF_FONTS,
    "/portal/project/**": PDF_FONTS,
    "/tasks/projects/**": PDF_FONTS,
  },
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
