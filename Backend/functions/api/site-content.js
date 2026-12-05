import { json } from '../_lib/auth.js';

export async function onRequestGet({ env }) {
  if (!env.DB) {
    console.error('Public site content API is missing the DB binding.');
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
    console.error('Failed to load site content:', error);
    return json({ error: 'No se pudo cargar el contenido.' }, 500);
  }
}

export function onRequest() {
  return json({ error: 'Método no permitido.' }, 405, { Allow: 'GET' });
}
