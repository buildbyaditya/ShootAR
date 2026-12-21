import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config.js';

export function registerHealthRoutes(app: FastifyInstance, config: AppConfig): void {
  app.get('/api/health', async () => ({
    status: 'ok',
    service: 'shootar',
    checkpoint: 1,
    storeDriver: config.STORE_DRIVER,
    httpsRequired: config.REQUIRE_HTTPS,
    privacyPolicy: {
      cameraFramesOnDeviceOnly: true,
      noFacialRecognition: true,
      unknownBystandersExcluded: true,
    },
    serverTime: new Date().toISOString(),
  }));
}
