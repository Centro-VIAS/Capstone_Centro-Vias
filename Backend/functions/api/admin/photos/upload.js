import { json } from '../../../_lib/auth.js';
import {
  deleteGitHubFile,
  getGitHubFile,
  githubConfig,
  putGitHubFile,
} from '../../../_lib/github.js';

const SLOT_IDS = new Set([
  'home-hero',
  'home-excursion',
  'home-activity',
  'activities-cooking',
  'activities-puzzles',
  'activities-recreation',
  'activities-outings',
  'team-feature',
  'donations-feature',
  'donations-story',
  'contact-feature',
]);
const ACTIVITY_SLOT_IDS = new Set([
  'activities-cooking',
  'activities-puzzles',
  'activities-recreation',
  'activities-outings',
]);
const DYNAMIC_ACTIVITY_SLOT_PATTERN =
  /^activity-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DYNAMIC_DONATION_STORY_SLOT_PATTERN =
  /^donations-story-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isActivityPhotoSlot(slot) {
  return (
    ACTIVITY_SLOT_IDS.has(slot) ||
    (typeof slot === 'string' && DYNAMIC_ACTIVITY_SLOT_PATTERN.test(slot))
  );
}

const MIME_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function decodeManifest(file) {
  if (!file?.content) return { manifest: {}, sha: file?.sha };
  const bytes = Uint8Array.from(atob(file.content.replace(/\n/g, '')), (character) =>
    character.charCodeAt(0),
  );
  const content = new TextDecoder().decode(bytes);
  try {
    return { manifest: JSON.parse(content), sha: file.sha };
  } catch (_error) {
    return { manifest: {}, sha: file.sha };
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.GITHUB_TOKEN) {
    return json({ error: 'GITHUB_TOKEN no está configurado.' }, 503);
  }

  let form;
  try {
    form = await request.formData();
  } catch (_error) {
    return json({ error: 'Solicitud no válida.' }, 400);
  }

  const slot = form.get('slot');
  const file = form.get('file');
  const isActivitySlot = typeof slot === 'string' && isActivityPhotoSlot(slot);
  const isTeamProfileSlot =
    typeof slot === 'string' && /^team-profile-[a-zA-Z0-9-]+$/.test(slot);
  const isDonationStorySlot =
    typeof slot === 'string' && DYNAMIC_DONATION_STORY_SLOT_PATTERN.test(slot);
  if (
    (!SLOT_IDS.has(slot) &&
      !isActivitySlot &&
      !isTeamProfileSlot &&
      !isDonationStorySlot) ||
    !(file instanceof File)
  ) {
    return json({ error: 'Slot o archivo no válido.' }, 400);
  }
  const alt = String(form.get('alt') || '').trim();
  if (isActivitySlot && (!alt || alt.length > 250)) {
    return json({ error: 'Escribe un texto alternativo de hasta 250 caracteres.' }, 400);
  }
  if (!MIME_EXTENSIONS[file.type]) {
    return json({ error: 'Solo se permiten JPG, PNG, WebP o GIF.' }, 400);
  }
  if (file.size > 5 * 1024 * 1024) {
    return json({ error: 'La imagen no puede superar 5 MB.' }, 400);
  }

  const config = githubConfig(env);
  let manifestFile = null;
  try {
    manifestFile = await getGitHubFile(config, 'Frontend/data/photos.json');
  } catch (_error) {
    manifestFile = null;
  }

  const { manifest, sha } = decodeManifest(manifestFile);
  const activityPhotoId = isActivitySlot ? crypto.randomUUID() : null;
  const previousEntry = manifest[slot];
  if (!activityPhotoId && previousEntry?.path) {
    try {
      const oldFile = await getGitHubFile(config, previousEntry.path);
      await deleteGitHubFile(
        config,
        previousEntry.path,
        oldFile.sha,
        `Remove previous photo for ${slot}`,
      );
    } catch (_error) {
      // Continue: a missing old file should not prevent a replacement.
    }
  }

  const extension = MIME_EXTENSIONS[file.type];
  const path = `Frontend/Images/photos/${slot}-${activityPhotoId || crypto.randomUUID()}.${extension}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  try {
    await putGitHubFile(
      config,
      path,
      btoa(binary),
      `Add photo for ${slot}`,
    );
  } catch (_error) {
    return json(
      {
        error:
          'GitHub rechazó la escritura. Confirma que GITHUB_TOKEN tiene permiso Contents: Read and write.',
      },
      403,
    );
  }

  const newPhoto = {
    id: activityPhotoId,
    path: `Images/photos/${path.split('/').pop()}`,
    alt,
  };
  const currentActivityPhotos = Array.isArray(previousEntry)
    ? previousEntry
    : previousEntry?.path
      ? [{ ...previousEntry, id: 'legacy' }]
      : [];
  const updatedManifest = {
    ...manifest,
    [slot]: activityPhotoId
      ? [...currentActivityPhotos, newPhoto]
      : { path: newPhoto.path, alt },
  };
  await putGitHubFile(
    config,
    'Frontend/data/photos.json',
    btoa(unescape(encodeURIComponent(JSON.stringify(updatedManifest, null, 2) + '\n'))),
    `Update photo manifest for ${slot}`,
    sha,
  );

  const result = { ok: true, slot, path: newPhoto.path };
  if (activityPhotoId) result.id = activityPhotoId;
  return json(result, 200);
}

export function onRequest() {
  return json({ error: 'Método no permitido.' }, 405, { Allow: 'POST' });
}
