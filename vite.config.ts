import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// In development the API runs separately (`npm run dev:server`) on port 8080.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://localhost:8080' },
  },
})
