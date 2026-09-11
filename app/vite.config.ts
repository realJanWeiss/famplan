import { defineConfig } from "vite";
import { devtools } from "@tanstack/devtools-vite";

import { tanstackStart } from "@tanstack/react-start/plugin/vite";

import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";

const verificationConfigPath = process.env.CLOUDFLARE_VITE_CONFIG_PATH;

const config = defineConfig({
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
            },
          }
        : process.env.AUTH_SIGN_IN_RATE_LIMIT_MAX
          ? (workerConfig) => ({
              vars: {
                ...workerConfig.vars,
                AUTH_SIGN_IN_RATE_LIMIT_MAX: process.env.AUTH_SIGN_IN_RATE_LIMIT_MAX,
              },
            })
          : undefined,
      persistState: process.env.CLOUDFLARE_VITE_PERSIST_STATE_PATH
        ? { path: process.env.CLOUDFLARE_VITE_PERSIST_STATE_PATH }
        : undefined,
      viteEnvironment: { name: "ssr" },
    }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
});

export default config;
