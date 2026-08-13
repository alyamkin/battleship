import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** Where the dev server should forward API and socket traffic. */
const backend = process.env.SERVER_ORIGIN ?? "http://localhost:4000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Listen on every interface so phones and other machines on the same
    // network can reach the dev server.
    host: true,
    port: 5173,
    strictPort: false,
    /**
     * The client talks to `/api` and `/socket.io` on its own origin, and Vite
     * forwards both to the game server. That means a device opening
     * http://<your-lan-ip>:5173 reaches the backend through the same address —
     * no per-device configuration, and no cross-origin requests at all.
     */
    proxy: {
      "/api": { target: backend, changeOrigin: true },
      "/socket.io": { target: backend, ws: true, changeOrigin: true },
    },
  },
});
