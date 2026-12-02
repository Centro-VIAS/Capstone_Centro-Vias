import { json } from '../_lib/auth.js';

const MAX_NAME_LENGTH = 80;
const MAX_MESSAGE_LENGTH = 2000;
const MAX_PAGE_SLUG_LENGTH = 120;
const MAX_MESSAGES_PER_DAY = 5;
const DAY_SECONDS = 24 * 60 * 60;
const COOLDOWN_SECONDS = 5 * 60;

function hasCommentsDatabase(env) {
  if (env.DB) return true;
  console.error('Public comments API is missing the DB binding.');
  return false;
}

function isValidPageSlug(pageSlug) {
  return (
    typeof pageSlug === 'string' &&
    pageSlug.length <= MAX_PAGE_SLUG_LENGTH &&
    /^[a-z0-9][a-z0-9/_-]*$/i.test(pageSlug)
  );
}

async function hashSubmitter(ip, secret) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(ip),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

export async function onRequestGet({ request, env }) {
  if (!hasCommentsDatabase(env)) {
    return json({ error: 'Los comentarios no están disponibles ahora.' }, 503);
  }

  const pageSlug = new URL(request.url).searchParams.get('pageSlug') || 'home';
  if (!isValidPageSlug(pageSlug)) {
    return json({ error: 'La página solicitada no es válida.' }, 400);
  }

  try {
    const result = await env.DB.prepare(
      `SELECT
         id,
         author_name AS authorName,
         content AS message,
         CAST(strftime('%s', created_at) AS INTEGER) * 1000 AS submittedAt
       FROM comments
       WHERE page_slug = ? AND status = 'approved'
       ORDER BY created_at DESC
       LIMIT 50`,
    )
      .bind(pageSlug)
      .all();
    return json({ reviews: result.results || [] });
  } catch (error) {
    console.error('Failed to load approved comments:', error);
    return json({ error: 'No se pudieron cargar los comentarios.' }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!hasCommentsDatabase(env)) {
    return json({ error: 'Los comentarios no están disponibles ahora.' }, 503);
  }

  if (!env.ADMIN_PASSWORD_HASH) {
    console.error('Public comments API is missing the ADMIN_PASSWORD_HASH secret.');
    return json({ error: 'No se pudo procesar el comentario ahora.' }, 503);
  }

  let body;
  try {
    const text = await request.text();
    if (text.length > 16_384) {
      return json({ error: 'La solicitud es demasiado grande.' }, 413);
    }
    body = JSON.parse(text);
  } catch (_error) {
    return json({ error: 'Solicitud no válida.' }, 400);
  }

  if (
    !body ||
    typeof body.authorName !== 'string' ||
    typeof body.message !== 'string'
  ) {
    return json({ error: 'Escribe tu nombre y un comentario.' }, 400);
  }

  const pageSlug = body.pageSlug || 'home';
  const authorName = body.authorName.trim();
  const message = body.message.trim();
  if (
    !isValidPageSlug(pageSlug) ||
    authorName.length < 1 ||
    authorName.length > MAX_NAME_LENGTH ||
    message.length < 1 ||
    message.length > MAX_MESSAGE_LENGTH
  ) {
    return json(
      { error: 'Revisa la página, el nombre y el comentario.' },
      400,
    );
  }

  const ip =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (!ip) {
    console.error('Public comments API could not determine the submitter IP.');
    return json({ error: 'No se pudo identificar tu conexión.' }, 503);
  }

  let submitterKey;
  try {
    submitterKey = await hashSubmitter(ip, env.ADMIN_PASSWORD_HASH);
  } catch (error) {
    console.error('Failed to derive the comment submitter key:', error);
    return json({ error: 'No se pudo procesar el comentario ahora.' }, 500);
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  try {
    const [, insertion] = await env.DB.batch([
      env.DB.prepare(
        `DELETE FROM comment_submissions
         WHERE CAST(strftime('%s', created_at) AS INTEGER) <= ?`,
      ).bind(nowSeconds - DAY_SECONDS),
      env.DB.prepare(
        `INSERT INTO comments (page_slug, author_name, content)
         SELECT ?, ?, ?
         WHERE (
           SELECT COUNT(*)
           FROM comment_submissions
           WHERE submitter_key = ?
             AND CAST(strftime('%s', created_at) AS INTEGER) > ?
         ) < ?
         AND (
           SELECT COALESCE(
             MAX(CAST(strftime('%s', created_at) AS INTEGER)),
             0
           )
           FROM comment_submissions
           WHERE submitter_key = ?
         ) <= ?`,
      ).bind(
        pageSlug,
        authorName,
        message,
        submitterKey,
        nowSeconds - DAY_SECONDS,
        MAX_MESSAGES_PER_DAY,
        submitterKey,
        nowSeconds - COOLDOWN_SECONDS,
      ),
      env.DB.prepare(
        `INSERT INTO comment_submissions (submitter_key)
         SELECT ? WHERE changes() = 1`,
      ).bind(submitterKey),
    ]);

    if (insertion.meta.changes === 1) {
      return json({ ok: true, status: 'pending' }, 201);
    }

    const limits = await env.DB.prepare(
      `SELECT
         MAX(CAST(strftime('%s', created_at) AS INTEGER)) AS last_submitted_at,
         SUM(
           CASE
             WHEN CAST(strftime('%s', created_at) AS INTEGER) > ? THEN 1
             ELSE 0
           END
         ) AS recent_count,
         MIN(
           CASE
             WHEN CAST(strftime('%s', created_at) AS INTEGER) > ?
             THEN CAST(strftime('%s', created_at) AS INTEGER)
           END
         ) AS oldest_recent_at
       FROM comment_submissions
       WHERE submitter_key = ?`,
    )
      .bind(
        nowSeconds - DAY_SECONDS,
        nowSeconds - DAY_SECONDS,
        submitterKey,
      )
      .first();

    const lastSubmittedAt = Number(limits?.last_submitted_at) || 0;
    if (lastSubmittedAt > nowSeconds - COOLDOWN_SECONDS) {
      const retryAfterSeconds =
        lastSubmittedAt + COOLDOWN_SECONDS - nowSeconds;
      return json(
        {
          error: `Espera ${retryAfterSeconds} segundos antes de enviar otro comentario.`,
          reason: 'cooldown',
          retryAfterSeconds,
        },
        429,
        { 'Retry-After': String(retryAfterSeconds) },
      );
    }

    if (Number(limits?.recent_count) >= MAX_MESSAGES_PER_DAY) {
      const oldestRecentAt = Number(limits.oldest_recent_at) || nowSeconds;
      const retryAfterSeconds = Math.max(
        1,
        oldestRecentAt + DAY_SECONDS - nowSeconds,
      );
      return json(
        {
          error: 'Ya enviaste cinco comentarios en las últimas 24 horas.',
          reason: 'daily_limit',
          retryAfterSeconds,
        },
        429,
        { 'Retry-After': String(retryAfterSeconds) },
      );
    }

    console.error('Comment submission was not inserted and no limit was reached.');
    return json({ error: 'No se pudo enviar el comentario.' }, 500);
  } catch (error) {
    console.error('Failed to submit comment:', error);
    return json({ error: 'No se pudo enviar el comentario ahora.' }, 500);
  }
}

export function onRequest() {
  return json({ error: 'Método no permitido.' }, 405, {
    Allow: 'GET, POST',
  });
}
