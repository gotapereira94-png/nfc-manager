import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  // No GitHub Pages o site fica em /<nome-do-repositorio>/ (definido pelo workflow em VITE_BASE)
  base: process.env.VITE_BASE || '/',
  plugins: [react(), tailwindcss()],
  build: { chunkSizeWarningLimit: 800 },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
})
