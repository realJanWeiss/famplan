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
              SEED_DEMO_DATA: process.env.SEED_DEMO_DATA ?? "false",
            },
          }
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
