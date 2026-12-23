import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { crx } from "@crxjs/vite-plugin";
import manifest from "./manifest.config.ts";

export default defineConfig({
    plugins: [vue(), crx({ manifest })],
    // The server's port comes from the repo root .env; only this variable (and VITE_*) reaches the bundle.
    envDir: "../..",
    envPrefix: ["VITE_", "AI_EXTENSION_PORT"],
});
