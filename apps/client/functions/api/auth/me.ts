import { jsonResponse, requireEdgeAuth, type PagesEnv } from '../../_lib/edge';

export const onRequestGet = async (context: { request: Request; env: PagesEnv }) => {
  const auth = await requireEdgeAuth(context.request, context.env);
  if (!auth.ok) return auth.response;
  return jsonResponse({ profile: auth.profile });
};
