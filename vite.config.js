import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// SITE_URL (set by the GitHub Action) makes the link-preview image use an absolute address,
// which WhatsApp, Facebook, X etc. require. Locally it is empty and the tags stay relative.
const site = process.env.SITE_URL || "";
const siteTags = { name: "site-url", transformIndexHtml: (html) => html.replaceAll("%SITE_URL%", site) };

// base "./" lets the app work on any GitHub Pages path (username.github.io/repo-name)
export default defineConfig({ plugins: [react(), siteTags], base: "./" });
