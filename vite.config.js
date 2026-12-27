import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    host: '0.0.0.0',
    port: 4173
  },
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              name: 'vendor-three-core',
              test: /[\\/]node_modules[\\/]three[\\/]build[\\/]three\.core\.js$/,
              priority: 50
            },
            {
              name: 'vendor-three',
              test: /[\\/]node_modules[\\/]three[\\/]/,
              priority: 40
            },
            {
              name: 'world3d',
              test: (id) =>
                /[\\/]src[\\/]world3d[\\/]/.test(id) && !/[\\/]InteriorScenes\.js$/.test(id),
              priority: 30
            },
            {
              name: 'game-data',
              test: (id) =>
                /[\\/]src[\\/]data[\\/]/.test(id) && !/[\\/]initialState\.js$/.test(id),
              priority: 25
            },
            {
              name: 'game-engine',
              test: (id) =>
                /[\\/]src[\\/]engine[\\/]/.test(id) || /[\\/]src[\\/]data[\\/]initialState\.js$/.test(id),
              priority: 20
            },
            {
              name: 'game-ui',
              test: (id) =>
                /[\\/]src[\\/]ui[\\/]/.test(id) && !/[\\/]app\.js$/.test(id),
              priority: 15
            }
          ]
        }
      }
    }
  }
});
