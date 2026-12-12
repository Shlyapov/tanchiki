import { defineConfig } from 'vite';

export default defineConfig({
    base: '/tanchiki/', 
    build: {
        outDir: 'dist',
        emptyOutDir: true
    }
});