import { defineConfig } from 'vite'
export default defineConfig({
  base: './', // important pour GitHub Pages
  build: {
    outDir: 'dist',
    target: 'es2018',
    minify: 'terser',
    cssCodeSplit: false,
    rollupOptions: {
      output: { manualChunks: undefined }
    }
  }
})
