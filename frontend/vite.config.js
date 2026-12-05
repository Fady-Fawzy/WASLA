// Enables React JSX and Fast Refresh in Vite.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        // Libraries change far less often than the app: keep them in their own long-cached chunks.
        codeSplitting: {
          groups: [
            { name: 'react', test: /[\/]node_modules[\/](react|react-dom|scheduler)[\/]/, priority: 3 },
            { name: 'router', test: /[\/]node_modules[\/]react-router[\/]/, priority: 2 },
          ],
        },
      },
    },
  },
});
