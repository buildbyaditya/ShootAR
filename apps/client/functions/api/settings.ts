import {
  getPlayerSettings,
  jsonResponse,
  readJsonBody,
  requireEdgeAuth,
  savePlayerSettings,
  type PagesEnv,
} from '../_lib/edge';

export const onRequestGet = async (context: { request: Request; env: PagesEnv }) => {
  const auth = await requireEdgeAuth(context.request, context.env);
  if (!auth.ok) return auth.response;
  const settings = await getPlayerSettings(context.env, auth.profile.id);
  return jsonResponse({ settings: settings ?? {} });
};

export const onRequestPut = async (context: { request: Request; env: PagesEnv }) => {
  const auth = await requireEdgeAuth(context.request, context.env);
  if (!auth.ok) return auth.response;
  const body = await readJsonBody<Record<string, unknown>>(context.request);
  if (!body.ok) return body.response;
  await savePlayerSettings(context.env, auth.profile.id, body.data);
  return jsonResponse({ settings: body.data });
};
