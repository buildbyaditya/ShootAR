import { getBaseUrl, jsonResponse, type PagesEnv } from '../_lib/edge';

export const onRequestGet = async (context: { request: Request; env: PagesEnv }) => {
  return jsonResponse({
    status: 'ok',
    service: 'shootar',
    runtime: 'cloudflare-pages-functions',
    appBaseUrl: getBaseUrl(context.request, context.env),
    privacyPolicy: {
      cameraFramesOnDeviceOnly: true,
      noFacialRecognition: true,
      unknownBystandersExcluded: true,
    },
    serverTime: new Date().toISOString(),
  });
};
