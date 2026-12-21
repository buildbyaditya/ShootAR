import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    host: true,
    port: 5173,
    // For mobile LAN testing, add @vitejs/plugin-basic-ssl or tunnel over HTTPS
    // because WebXR, getUserMedia, and DeviceOrientationEvent require HTTPS.
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
