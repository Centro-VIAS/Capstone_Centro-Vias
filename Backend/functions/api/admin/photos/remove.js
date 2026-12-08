import { json } from '../../../_lib/auth.js';
import {
  deleteGitHubFile,
  getGitHubFile,
  githubConfig,
  putGitHubFile,
} from '../../../_lib/github.js';

const ACTIVITY_SLOT_IDS = new Set([
  'activities-cooking',
  'activities-puzzles',
  'activities-recreation',
  'activities-outings',
]);
const DYNAMIC_ACTIVITY_SLOT_PATTERN =
  /^activity-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isActivityPhotoSlot(slot) {
  return (
    ACTIVITY_SLOT_IDS.has(slot) ||
    (typeof slot === 'string' && DYNAMIC_ACTIVITY_SLOT_PATTERN.test(slot))
  );
}

function decodeManifest(file) {
  if (!file?.content) return { manifest: {}, sha: file?.sha };
  const content = new TextDecoder().decode(
    Uint8Array.from(atob(file.content.replace(/\n/g, '')), (character) =>
      character.charCodeAt(0),
    ),
  );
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

  let body;
  try {
    body = await request.json();
  } catch (_error) {
    return json({ error: 'Solicitud no válida.' }, 400);
  }
  if (typeof body.slot !== 'string') {
    return json({ error: 'Slot requerido.' }, 400);
  }

  const config = githubConfig(env);
  let manifestFile;
  try {
    manifestFile = await getGitHubFile(config, 'Frontend/data/photos.json');
  } catch (_error) {
    return json({ ok: true, slot: body.slot }, 200);
  }

  const { manifest, sha } = decodeManifest(manifestFile);
  const entry = manifest[body.slot];
  if (!entry) return json({ ok: true, slot: body.slot }, 200);

  let photosToRemove;
  let remainingPhotos;
  if (isActivityPhotoSlot(body.slot) && Array.isArray(entry)) {
    if (typeof body.photoId === 'string') {
      const photoIndex = entry.findIndex((photo) => photo.id === body.photoId);
      if (photoIndex < 0) {
        return json({ error: 'La foto seleccionada no existe.' }, 404);
      }
      photosToRemove = [entry[photoIndex]];
      remainingPhotos = entry.filter((_, index) => index !== photoIndex);
    } else {
      photosToRemove = entry;
    }
  } else if (isActivityPhotoSlot(body.slot) && typeof body.photoId === 'string') {
    if (body.photoId !== 'legacy') {
      return json({ error: 'La foto seleccionada no existe.' }, 404);
    }
    photosToRemove = [entry];
  } else {
    photosToRemove = Array.isArray(entry) ? entry : [entry];
  }

  for (const photo of photosToRemove) {
    if (typeof photo?.path !== 'string') continue;
    const repositoryPath = `Frontend/${photo.path}`;
    try {
      const imageFile = await getGitHubFile(config, repositoryPath);
      await deleteGitHubFile(
        config,
        repositoryPath,
        imageFile.sha,
        `Remove photo for ${body.slot}`,
      );
    } catch (_error) {
      // The manifest can still be updated if an image file is already missing.
    }
  }

  if (remainingPhotos) {
    if (remainingPhotos.length > 0) {
      manifest[body.slot] = remainingPhotos;
    } else {
      delete manifest[body.slot];
    }
  } else {
    delete manifest[body.slot];
  }
  await putGitHubFile(
    config,
    'Frontend/data/photos.json',
    btoa(unescape(encodeURIComponent(JSON.stringify(manifest, null, 2) + '\n'))),
    `Restore placeholder for ${body.slot}`,
    sha,
  );

  return json({ ok: true, slot: body.slot }, 200);
}

export function onRequest() {
  return json({ error: 'Método no permitido.' }, 405, { Allow: 'POST' });
}
