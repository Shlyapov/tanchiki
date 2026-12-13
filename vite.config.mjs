import { defineConfig } from 'vite';

export default defineConfig(({ command }) => {
  // При сборке (build) используем имя твоего репозитория на GitHub.
  // ВАЖНО: Проверь, как точно называется репозиторий. На скринах было "tanchiki1", а тут "tanchiki".
  // Если репозиторий называется tanchiki1, напиши '/tanchiki1/'.
  // При локальном запуске (serve) используем корень '/'.
  const base = command === 'build' ? '/tanchiki/' : '/';

  return {
    base,
    build: {
      outDir: 'dist',
      emptyOutDir: true
    }
  };
});