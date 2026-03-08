import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3838,
    strictPort: true,
    host: true,
    allowedHosts: ['soundinformation.test'],
    proxy: {
      '/api': {
        target: 'http://localhost:3839',
        changeOrigin: true,
      },
    },
  },
})
