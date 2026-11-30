import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// El navegador solo habla con este servidor (/api/...) y Vite reenvía los pedidos a la
// API elegida. Para el navegador es el mismo origen, así que ninguna API necesita CORS.
// La implementación se elige con API_TARGET, por ejemplo: API_TARGET=http://127.0.0.1:3000 npm run dev
const apiTarget = process.env.API_TARGET ?? "http://127.0.0.1:8000";

const proxy = {
  "/api": {
    target: apiTarget,
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api/, ""),
  },
};

export default defineConfig({
  plugins: [react()],
  define: {
    __API_TARGET__: JSON.stringify(apiTarget), // se muestra al pie de la página
  },
  server: { proxy },
  preview: { proxy },
});
