import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

function backend(prefix: string, port: number) {
  return {
    target: `http://127.0.0.1:${port}`,
    rewrite: (path: string) => path.slice(prefix.length),
  };
}

export default defineConfig({
  plugins: [react()],
  build: { target: "es2023" },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/go/": backend("/go", 8080),
      "/py/": backend("/py", 5000),
    },
  },
});
