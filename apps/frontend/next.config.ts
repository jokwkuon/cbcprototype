import type { NextConfig } from "next";
const allowedOrigins = new Set(["localhost:3000", "127.0.0.1:3000"]);
const codespaceName = process.env.CODESPACE_NAME;
const codespacesDomain = process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN || "app.github.dev";
if (codespaceName) allowedOrigins.add(`${codespaceName}-3000.${codespacesDomain}`);
if (process.env.NEXT_SERVER_ACTION_ALLOWED_ORIGINS) {
  process.env.NEXT_SERVER_ACTION_ALLOWED_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean).forEach((origin) => allowedOrigins.add(origin));
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["pdfjs-dist"],
  outputFileTracingIncludes: { "/api/document-imports": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"] },
  ...(process.env.CBC_NEXT_DIST ? { distDir: process.env.CBC_NEXT_DIST } : {}),
  experimental: { agentUpgrade: "security", serverActions: { allowedOrigins: [...allowedOrigins] } },
};
export default nextConfig;
