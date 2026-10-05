import { defineConfig } from "vite";
import { devtools } from "@tanstack/devtools-vite";

import { tanstackStart } from "@tanstack/react-start/plugin/vite";

import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import { cloudflare } from "@cloudflare/vite-plugin";

const verificationConfigPath = process.env.CLOUDFLARE_VITE_CONFIG_PATH;
const authSignInRateLimitMax = process.env.AUTH_SIGN_IN_RATE_LIMIT_MAX;
const viteCacheDirectory = process.env.FAMPLAN_VITE_CACHE_DIR;

const config = defineConfig({
  ...(viteCacheDirectory ? { cacheDir: viteCacheDirectory } : {}),
  css: {
    transformer: "lightningcss",
  },
  resolve: {
    tsconfigPaths: true,
    dedupe: ["react", "react-dom"],
  },
  plugins: [
    devtools(),
    cloudflare({
      configPath: verificationConfigPath,
      config: verificationConfigPath
        ? {
            vars: {
              BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "",
              BETTER_AUTH_URL: process.env.BETTER_AUTH_URL ?? "",
              AUTH_SIGN_IN_RATE_LIMIT_MAX: process.env.AUTH_SIGN_IN_RATE_LIMIT_MAX ?? "",
              AUTH_OAUTH_AUTHORIZATION_RATE_LIMIT_MAX:
                process.env.AUTH_OAUTH_AUTHORIZATION_RATE_LIMIT_MAX ?? "",
              AUTH_OAUTH_TOKEN_RATE_LIMIT_MAX: process.env.AUTH_OAUTH_TOKEN_RATE_LIMIT_MAX ?? "",
              AUTH_OAUTH_REGISTRATION_RATE_LIMIT_MAX:
                process.env.AUTH_OAUTH_REGISTRATION_RATE_LIMIT_MAX ?? "",
            },
          }
        : authSignInRateLimitMax
          ? (workerConfig) => ({
              vars: {
                ...workerConfig.vars,
                AUTH_SIGN_IN_RATE_LIMIT_MAX: authSignInRateLimitMax,
                AUTH_OAUTH_AUTHORIZATION_RATE_LIMIT_MAX:
                  process.env.AUTH_OAUTH_AUTHORIZATION_RATE_LIMIT_MAX ?? "",
                AUTH_OAUTH_TOKEN_RATE_LIMIT_MAX: process.env.AUTH_OAUTH_TOKEN_RATE_LIMIT_MAX ?? "",
                AUTH_OAUTH_REGISTRATION_RATE_LIMIT_MAX:
                  process.env.AUTH_OAUTH_REGISTRATION_RATE_LIMIT_MAX ?? "",
                ...(process.env.BETTER_AUTH_URL
                  ? { BETTER_AUTH_URL: process.env.BETTER_AUTH_URL }
                  : {}),
                ...(process.env.BETTER_AUTH_SECRET
                  ? { BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET }
                  : {}),
              },
            })
          : undefined,
      persistState: process.env.CLOUDFLARE_VITE_PERSIST_STATE_PATH
        ? { path: process.env.CLOUDFLARE_VITE_PERSIST_STATE_PATH }
        : undefined,
      viteEnvironment: { name: "ssr" },
    }),
    tanstackStart(),
    viteReact(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
});

export default config;
