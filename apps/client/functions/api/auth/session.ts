import {
  checkRateLimit,
  issueSessionToken,
  jsonResponse,
  readJsonBody,
  saveProfile,
  type EdgePlayerProfile,
  type PagesEnv,
} from '../../_lib/edge';

const VALID_AVATARS = new Set([
  'wolf-crest',
  'ember-hound',
  'claw-visor',
  'cinder-prism',
  'eagle-crest',
  'aero-chevron',
  'glider-visor',
  'cobalt-spark',
]);

export const onRequestPost = async (context: { request: Request; env: PagesEnv }) => {
  const rl = await checkRateLimit(context.request, context.env, 'auth_session', 90);
  if (rl) return rl;

  const body = await readJsonBody<{
    displayName?: string;
    avatarId?: string;
    preferredTeam?: 'wolves' | 'eagles' | 'any';
    safetyBriefingAccepted?: boolean;
    safetyVersion?: string;
  }>(context.request);
  if (!body.ok) return body.response;

  const displayName = (body.data.displayName ?? '').trim();
  const avatarId = body.data.avatarId ?? 'wolf-crest';
  const preferredTeam = body.data.preferredTeam ?? 'any';

  if (body.data.safetyBriefingAccepted !== true) {
    return jsonResponse(
      { error: 'VALIDATION_ERROR', message: 'You must complete the safety & privacy briefing.' },
      400,
    );
  }
  if (displayName.length < 2 || displayName.length > 24 || !/^[a-zA-Z0-9 _-]+$/.test(displayName)) {
    return jsonResponse(
      { error: 'VALIDATION_ERROR', message: 'Display name must be 2–24 safe characters.' },
      400,
    );
  }
  if (!VALID_AVATARS.has(avatarId)) {
    return jsonResponse(
      { error: 'VALIDATION_ERROR', message: 'Select a valid non-photo vector avatar.' },
      400,
    );
  }

  const now = new Date().toISOString();
  const profile: EdgePlayerProfile = {
    id: crypto.randomUUID(),
    displayName,
    avatarId,
    preferredTeam:
      preferredTeam === 'wolves' || preferredTeam === 'eagles' ? preferredTeam : 'any',
    safetyAcceptedAt: now,
    safetyVersion: body.data.safetyVersion ?? '1.0.0',
    createdAt: now,
  };

  await saveProfile(context.env, profile);
  const { token, expiresAt } = await issueSessionToken(profile.id, context.env);

  return jsonResponse({ token, expiresAt, profile }, 201);
};
