import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), tailwind()],
  build: {
    outDir: mode === 'localai' ? 'dist-local' : 'dist',
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
  server: { host: '127.0.0.1' },
  test: { include: ['src/**/*.test.ts'] },
}))
