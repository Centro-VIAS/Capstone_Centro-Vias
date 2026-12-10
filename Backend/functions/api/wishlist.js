import { json } from '../_lib/auth.js';

export async function onRequestGet({ env }) {
  if (!env.DB) {
    console.error('Public wishlist API is missing the DB binding.');
    return json({ error: 'La lista de deseos no está disponible ahora.' }, 503);
  }

  try {
    const result = await env.DB.prepare(
      `SELECT item_id AS itemId, name, image_url AS imageUrl, price,
              amazon_url AS amazonUrl
       FROM wishlist_products
       ORDER BY position ASC
       LIMIT 4`,
    ).all();

    return json({ products: result.results || [] });
  } catch (error) {
    console.error('Failed to load synchronized wishlist products:', error);
    return json({ error: 'No se pudo cargar la lista de deseos.' }, 500);
  }
}

export function onRequest() {
  return json({ error: 'Método no permitido.' }, 405, { Allow: 'GET' });
}
