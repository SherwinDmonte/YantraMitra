import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true, // fail instead of silently switching ports (Express CORS expects 5173)
  },
  // Component and unit tests (Vitest + React Testing Library): npm test
  test: {
    environment: 'jsdom',
    // Lets React Testing Library register its automatic cleanup after each test.
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}'],
    css: false,
  },
});
