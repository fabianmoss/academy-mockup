import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Project site is served from https://<user>.github.io/academy-mockup/
export default defineConfig({
  base: '/academy-mockup/',
  plugins: [react()],
})
