import { assertSelfHostEnvironment } from "./bin/selfhost-guard.mjs";
assertSelfHostEnvironment();
import type { NextConfig } from "next";
// Each guide serves HTML or Markdown by Accept. Keep in step with lib/articles/index.ts.
const GUIDE_PATHS = ["/run-android-emulator-in-the-cloud-free", "/free-cloud-android-emulator-for-ai-agents", "/android-emulator-in-github-codespaces", "/test-apk-online", "/android-emulator-for-low-ram-laptop", "/android-emulator-without-vt-x"];

/** Applied to every response. Script sources are not restricted yet: that needs a per-request
    nonce, which forces dynamic rendering. frame-ancestors blocks clickjacking now. */
const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Browsers ignore HSTS on plain HTTP, so localhost and LAN testing are not affected.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // These pages serve HTML or Markdown by Accept, so caches must key on it.
      { source: "/", headers: [{ key: "Vary", value: "Accept" }] },
      { source: "/self-host", headers: [{ key: "Vary", value: "Accept" }] },
      { source: "/compare", headers: [{ key: "Vary", value: "Accept" }] },
      { source: "/faq", headers: [{ key: "Vary", value: "Accept" }] },
      ...GUIDE_PATHS.map(source => ({ source, headers: [{ key: "Vary", value: "Accept" }] })),
    ];
  },
  // AI agents that send Accept: text/markdown get the Markdown copy of the page.
  async rewrites() {
    const md = [{ type: "header" as const, key: "accept", value: ".*text/markdown.*" }];
    return { beforeFiles: [
      { source: "/", has: md, destination: "/index.md" },
      { source: "/self-host", has: md, destination: "/self-host.md" },
      { source: "/compare", has: md, destination: "/compare.md" },
      { source: "/faq", has: md, destination: "/faq.md" },
      ...GUIDE_PATHS.map(source => ({ source, has: md, destination: `${source}.md` })),
    ] };
  },
  // OAuth callback URLs contain one-time codes. Never write request URLs to dev logs.
  logging: { incomingRequests: false },
  // Changelog posters come from the public Blob store "emuly-media" (lib/changelog.ts).
  images: { remotePatterns: [{ protocol: "https", hostname: "zidvdhk6py3pds0o.public.blob.vercel-storage.com", pathname: "/changelog/**" }] },
  cacheComponents: true,
  partialPrefetching: true,
  // Codespace tunnel stack (lib/github/codespace-tunnel.ts). These packages use optional
  // requires (node-rsa, cpu-features) and native Node APIs, so load them with plain require.
  // GET /v1/cli serves this file; a traced deployment must contain it.
  outputFileTracingIncludes: { "/v1/cli": ["./bin/emuly.mjs"] },
  // Vercel uses Turso through @libsql/client/web, so native SQLite (about 9 MB per function) is dead
  // weight. lib/data/async-database.ts loads it only for file: URLs. Self-host copies full node_modules.
  outputFileTracingExcludes: { "*": ["node_modules/**/@libsql/{linux,darwin,win32}-*/**", "node_modules/**/libsql/**"] },
  serverExternalPackages: [
    "@microsoft/dev-tunnels-connections", "@microsoft/dev-tunnels-management",
    "@microsoft/dev-tunnels-contracts", "@microsoft/dev-tunnels-ssh", "@microsoft/dev-tunnels-ssh-tcp",
    "@grpc/grpc-js", "ssh2",
  ],
};

export default nextConfig;
