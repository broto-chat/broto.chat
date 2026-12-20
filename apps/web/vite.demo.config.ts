import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

const brotoPetDentroDaPagina = (): Plugin => ({
  name: 'broto-inline',
  transformIndexHtml(html) {
    const js = readFileSync(new URL('./public/broto-pet.js', import.meta.url), 'utf8').replace(
      /<\/script/gi,
      '<\\/script',
    )
    return html.replace('<!--broto-pet-->', () => `<script>${js}</script>`)
  },
})

export default defineConfig({
  plugins: [react(), brotoPetDentroDaPagina(), viteSingleFile()],
  define: { 'import.meta.env.VITE_ROTA': JSON.stringify('memoria') },
  publicDir: false,
  build: {
    minify: process.env.SEM_MINIFICAR ? false : 'esbuild',
    outDir: 'dist-demo',
    rollupOptions: { input: 'demo.html' },
  },
})
