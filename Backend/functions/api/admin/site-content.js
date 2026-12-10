import { getValidSession, json } from '../../_lib/auth.js';

const MAX_CONTENT_FIELDS = 150;
const MAX_CONTENT_LENGTH = 32_768;
const MAX_REQUEST_LENGTH = 65_536;
const MAX_APPLICATION_OPTIONS = 20;
const CONTENT_KEY_PATTERN =
  /^(shared|home|team|activities|donations|contact)\.[a-zA-Z0-9._-]{1,100}$/;
const ACTIVITY_ITEM_KEY_PATTERN =
  /^activities\.item\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const IMPACT_STORY_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidApplicationOptions(value) {
  let options;
  try {
    options = JSON.parse(value);
  } catch (_error) {
    return false;
  }

  return (
    Array.isArray(options) &&
    options.length <= MAX_APPLICATION_OPTIONS &&
    options.every((option) => {
      if (
        !option ||
        typeof option.label !== 'string' ||
        option.label.trim().length < 1 ||
        option.label.trim().length > 120 ||
        typeof option.url !== 'string' ||
        option.url.length > 1000
      ) {
        return false;
      }

      try {
        const url = new URL(option.url);
        return url.protocol === 'https:' || url.protocol === 'http:';
      } catch (_error) {
        return false;
      }
    })
  );
}

function isValidActivityItem(key, value) {
  const match = key.match(ACTIVITY_ITEM_KEY_PATTERN);
  if (!match) return false;

  let activity;
  try {
    activity = JSON.parse(value);
  } catch (_error) {
    return false;
  }

  return (
    activity &&
    typeof activity === 'object' &&
    !Array.isArray(activity) &&
    activity.id === match[1].toLowerCase() &&
    typeof activity.label === 'string' &&
    activity.label.trim().length > 0 &&
    activity.label.trim().length <= 80 &&
    typeof activity.title === 'string' &&
    activity.title.trim().length > 0 &&
    activity.title.trim().length <= 100 &&
    typeof activity.description === 'string' &&
    activity.description.trim().length > 0 &&
    activity.description.trim().length <= 1000 &&
    typeof activity.details === 'string' &&
    activity.details.length <= 2000
  );
}

function isValidImpactStories(value) {
  let stories;
  try {
    stories = JSON.parse(value);
  } catch (_error) {
    return false;
  }

  if (!Array.isArray(stories)) return false;

  const ids = new Set();
  return stories.every((story) => {
    if (
      !story ||
      typeof story.id !== 'string' ||
      !IMPACT_STORY_ID_PATTERN.test(story.id) ||
      ids.has(story.id.toLowerCase()) ||
      typeof story.quote !== 'string' ||
      story.quote.trim().length < 1 ||
      story.quote.length > 2000 ||
      typeof story.author !== 'string' ||
      story.author.trim().length < 1 ||
      story.author.length > 200
    ) {
      return false;
    }

    ids.add(story.id.toLowerCase());
    return true;
  });
}

async function hasAdminAccess(request, env) {
  return Boolean(await getValidSession(request, env));
}

export async function onRequestGet({ request, env }) {
  if (!(await hasAdminAccess(request, env))) {
    return json({ error: 'No autorizado.' }, 401);
  }
  if (!env.DB) {
    console.error('Admin site content API is missing the DB binding.');
    return json({ error: 'El contenido no está disponible ahora.' }, 503);
  }

  try {
    const result = await env.DB.prepare(
      'SELECT content_key AS key, content_value AS value FROM site_content',
    ).all();
    const content = Object.fromEntries(
      (result.results || []).map(({ key, value }) => [key, value]),
    );
    return json({ content });
  } catch (error) {
    console.error('Failed to load admin site content:', error);
    return json({ error: 'No se pudo cargar el contenido.' }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!(await hasAdminAccess(request, env))) {
    return json({ error: 'No autorizado.' }, 401);
  }
  if (!env.DB) {
    console.error('Admin site content API is missing the DB binding.');
    return json({ error: 'El contenido no está disponible ahora.' }, 503);
  }

  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_REQUEST_LENGTH) {
      return json({ error: 'La solicitud es demasiado grande.' }, 413);
    }
    body = JSON.parse(text);
  } catch (_error) {
    return json({ error: 'Solicitud no válida.' }, 400);
  }

  const content = body?.content;
  const entries =
    content && typeof content === 'object' && !Array.isArray(content)
      ? Object.entries(content)
      : [];
  if (
    entries.length === 0 ||
    entries.length > MAX_CONTENT_FIELDS ||
    entries.some(
      ([key, value]) =>
        !CONTENT_KEY_PATTERN.test(key) ||
        typeof value !== 'string' ||
        value.length > MAX_CONTENT_LENGTH ||
        (key.startsWith('activities.item.') &&
          !isValidActivityItem(key, value)) ||
        (key === 'donations.impactStories' &&
          !isValidImpactStories(value)) ||
        (key === 'contact.applicationOptions' &&
          !isValidApplicationOptions(value)),
    )
  ) {
    return json({ error: 'Los campos de contenido no son válidos.' }, 400);
  }

  try {
    await env.DB.batch(
      entries.map(([key, value]) =>
        env.DB.prepare(
          `INSERT INTO site_content (content_key, content_value, updated_at)
           VALUES (?, ?, CURRENT_TIMESTAMP)
           ON CONFLICT(content_key) DO UPDATE SET
             content_value = excluded.content_value,
             updated_at = CURRENT_TIMESTAMP`,
        ).bind(key, value),
      ),
    );
    return json({ ok: true, saved: entries.length });
  } catch (error) {
    console.error('Failed to save admin site content:', error);
    return json({ error: 'No se pudo guardar el contenido.' }, 500);
  }
}

export function onRequest() {
  return json({ error: 'Método no permitido.' }, 405, {
    Allow: 'GET, POST',
  });
}
