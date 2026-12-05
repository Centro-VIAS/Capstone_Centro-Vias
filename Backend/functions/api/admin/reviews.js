import { getValidSession, json } from '../../_lib/auth.js';

export async function onRequestGet({ request, env }) {
  const session = await getValidSession(request, env);
  if (!session) {
    return json({ error: 'No autorizado.' }, 401);
  }

  if (!env.DB) {
    console.error('Admin comments API is missing the DB binding.');
    return json({ error: 'La cola de comentarios no está disponible.' }, 503);
  }

  const status = new URL(request.url).searchParams.get('status') || 'pending';
  if (!['pending', 'approved'].includes(status)) {
    return json({ error: 'El estado solicitado no es válido.' }, 400);
  }

  try {
    const [pending, approved] = await Promise.all([
      env.DB.prepare(
        `SELECT
           id,
           author_name AS authorName,
           content AS message,
           CAST(strftime('%s', created_at) AS INTEGER) * 1000 AS submittedAt
         FROM comments
         WHERE status = 'pending'
         ORDER BY created_at ASC
         LIMIT 100`,
      ).all(),
      env.DB.prepare(
        `SELECT
           id,
           author_name AS authorName,
           content AS message,
           CAST(strftime('%s', created_at) AS INTEGER) * 1000 AS submittedAt
         FROM comments
         WHERE status = 'approved'
         ORDER BY created_at DESC
         LIMIT 100`,
      ).all(),
    ]);
    return json({
      reviews: pending.results || [],
      approvedReviews: approved.results || [],
    });
  } catch (error) {
    console.error('Failed to load admin comments:', error);
    return json({ error: 'No se pudieron cargar los comentarios.' }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  const session = await getValidSession(request, env);
  if (!session) {
    return json({ error: 'No autorizado.' }, 401);
  }
  if (!env.DB) {
    console.error('Admin comments API is missing the DB binding.');
    return json({ error: 'La cola de comentarios no está disponible.' }, 503);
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

  if (!Number.isSafeInteger(body?.id) || body.id < 1) {
    return json({ error: 'El comentario solicitado no es válido.' }, 400);
  }

  if (body.action === 'edit') {
    if (
      typeof body.authorName !== 'string' ||
      typeof body.message !== 'string' ||
      body.authorName.trim().length < 1 ||
      body.authorName.trim().length > MAX_NAME_LENGTH ||
      body.message.trim().length < 1 ||
      body.message.trim().length > MAX_MESSAGE_LENGTH
    ) {
      return json(
        { error: 'El nombre y el comentario deben tener contenido válido.' },
        400,
      );
    }

    try {
      const result = await env.DB.prepare(
        `UPDATE comments
         SET author_name = ?, content = ?
         WHERE id = ? AND status = 'approved' AND page_slug = 'home'`,
      )
        .bind(body.authorName.trim(), body.message.trim(), body.id)
        .run();

      if (result.meta.changes !== 1) {
        return json(
          { error: 'El comentario aprobado ya no existe o no se puede editar.' },
          409,
        );
      }

      return json({ ok: true, action: 'edit' });
    } catch (error) {
      console.error('Failed to edit approved comment:', error);
      return json({ error: 'No se pudo editar el comentario.' }, 500);
    }
  }

  if (body.action === 'delete') {
    try {
      const result = await env.DB.prepare(
        `DELETE FROM comments
         WHERE id = ? AND status = 'approved' AND page_slug = 'home'`,
      )
        .bind(body.id)
        .run();

      if (result.meta.changes !== 1) {
        return json(
          { error: 'El comentario aprobado ya no existe o no se puede eliminar.' },
          409,
        );
      }

      return json({ ok: true, action: 'delete' });
    } catch (error) {
      console.error('Failed to delete approved comment:', error);
      return json({ error: 'No se pudo eliminar el comentario.' }, 500);
    }
  }

  if (!['approved', 'rejected'].includes(body.status)) {
    return json({ error: 'La decisión de moderación no es válida.' }, 400);
  }

  try {
    const result = await env.DB.prepare(
      `UPDATE comments
       SET status = ?
       WHERE id = ? AND status = 'pending'`,
    )
      .bind(body.status, body.id)
      .run();

    if (result.meta.changes !== 1) {
      return json(
        { error: 'El comentario ya fue revisado o no existe.' },
        409,
      );
    }

    return json({ ok: true, status: body.status });
  } catch (error) {
    console.error('Failed to moderate comment:', error);
    return json({ error: 'No se pudo guardar la decisión.' }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  const session = await getValidSession(request, env);
  if (!session) {
    return json({ error: 'No autorizado.' }, 401);
  }

  if (!env.DB) {
    console.error('Admin comments API is missing the DB binding.');
    return json({ error: 'La cola de comentarios no está disponible.' }, 503);
  }

  let body;
  try {
    body = await request.json();
  } catch (_error) {
    return json({ error: 'Solicitud no válida.' }, 400);
  }

  if (!Number.isSafeInteger(body?.id) || body.id < 1) {
    return json({ error: 'El comentario seleccionado no es válido.' }, 400);
  }

  try {
    const result = await env.DB.prepare(
      `DELETE FROM comments
       WHERE id = ? AND status = 'approved'`,
    )
      .bind(body.id)
      .run();

    if (result.meta.changes !== 1) {
      return json(
        { error: 'El comentario aprobado ya no existe o ya fue eliminado.' },
        409,
      );
    }

    return json({ ok: true });
  } catch (error) {
    console.error('Failed to delete approved comment:', error);
    return json({ error: 'No se pudo eliminar el comentario.' }, 500);
  }
}

export function onRequest() {
  return json({ error: 'Método no permitido.' }, 405, {
    Allow: 'GET, POST, DELETE',
  });
}
