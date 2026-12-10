const AMAZON_ORIGIN = 'https://www.amazon.com';
const PAGE_SIZE = 30;
const MAX_PAGES = 20;
const DISPLAY_LIMIT = 4;
const ASIN_PATTERN = /^[A-Z0-9]{10}$/i;
const REGISTRY_ID_PATTERN = /^[A-Z0-9]{8,20}$/i;

function decodeHtmlEntities(value) {
  const namedEntities = {
    amp: '&',
    apos: "'",
    gt: '>',
    lt: '<',
    nbsp: ' ',
    quot: '"',
  };

  return value.replace(
    /&(#x[\da-f]+|#\d+|amp|apos|gt|lt|nbsp|quot);/gi,
    (entity, code) => {
      if (code[0] !== '#') return namedEntities[code.toLowerCase()] || entity;
      const isHex = code[1].toLowerCase() === 'x';
      const point = Number.parseInt(code.slice(isHex ? 2 : 1), isHex ? 16 : 10);
      if (!Number.isInteger(point) || point < 0 || point > 0x10ffff) return entity;
      try {
        return String.fromCodePoint(point);
      } catch (_error) {
        return entity;
      }
    },
  );
}

function getProductUrl(product) {
  const asin = typeof product.asin === 'string' ? product.asin.trim() : '';
  if (ASIN_PATTERN.test(asin)) {
    return `https://www.amazon.com/dp/${asin}`;
  }

  if (typeof product.productUrl === 'string') {
    try {
      const url = new URL(product.productUrl);
      if (
        url.protocol === 'https:' &&
        (url.hostname === 'amazon.com' || url.hostname.endsWith('.amazon.com'))
      ) {
        return url.href;
      }
    } catch (_error) {
      // Fall through and reject products without a safe Amazon destination.
    }
  }

  throw new Error('Amazon returned an item without a valid product destination.');
}

function isPurchased(product) {
  const quantity = (value) => {
    if (
      (typeof value !== 'number' && typeof value !== 'string') ||
      (typeof value === 'string' && !value.trim())
    ) {
      return null;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };
  const purchased = quantity(product.qtyPurchased);
  const requested = quantity(product.qtyRequested);
  return (
    purchased !== null &&
    requested !== null &&
    purchased >= requested
  );
}

function normalizeProduct(product) {
  if (!product || typeof product !== 'object') {
    throw new Error('Amazon returned an invalid wishlist item.');
  }

  const itemId = typeof product.itemId === 'string' ? product.itemId.trim() : '';
  if (!itemId) throw new Error('Amazon returned a wishlist item without an item ID.');

  const name =
    typeof product.productTitle === 'string'
      ? decodeHtmlEntities(product.productTitle).trim()
      : '';
  if (!name) throw new Error(`Amazon wishlist item ${itemId} has no product title.`);

  const imageUrl =
    typeof product.imageUrl === 'string' && product.imageUrl.startsWith('https://')
      ? product.imageUrl
      : null;
  const price =
    typeof product.displayableProductPrice?.displayString === 'string' &&
    product.displayableProductPrice.displayString.trim()
      ? product.displayableProductPrice.displayString.trim()
      : null;

  return {
    itemId,
    asin:
      typeof product.asin === 'string' && ASIN_PATTERN.test(product.asin.trim())
        ? product.asin.trim().toUpperCase()
        : null,
    name,
    imageUrl,
    price,
    amazonUrl: getProductUrl(product),
  };
}

function createProductsUrl(registryId, pageToken) {
  const url = new URL(
    `/registries/education/${encodeURIComponent(registryId)}/products`,
    AMAZON_ORIGIN,
  );
  url.searchParams.set('viewType', 'GUEST_VIEW');
  url.searchParams.set('pageSize', String(PAGE_SIZE));
  url.searchParams.set('usePUI', 'true');

  if (pageToken) {
    url.searchParams.set('pageToken', pageToken);
  } else {
    url.searchParams.set('phaseFilter', 'UN_PURCHASED');
    url.searchParams.set('sort', 'PRIORITY');
    url.searchParams.set('direction', 'DESC');
    url.searchParams.set('filter', 'ALL');
    url.searchParams.set('giftSurpriseEnabled', 'false');
    url.searchParams.set('isGuestOwnerOfRegistry', 'false');
  }

  return url;
}

export async function fetchWishlistProducts(
  registryId,
  { fetchImpl = fetch } = {},
) {
  if (typeof registryId !== 'string' || !REGISTRY_ID_PATTERN.test(registryId)) {
    throw new Error('A valid Amazon wishlist registry ID is required.');
  }

  const products = [];
  const seenItemIds = new Set();
  const seenPageTokens = new Set();
  let pageToken = null;

  for (let pageNumber = 0; pageNumber < MAX_PAGES; pageNumber += 1) {
    const response = await fetchImpl(createProductsUrl(registryId, pageToken), {
      headers: {
        Accept: 'application/json, text/plain, */*',
        Referer: `${AMAZON_ORIGIN}/registries/gl/guest-view/${registryId}?language=en-US`,
        'User-Agent': 'Mozilla/5.0 (compatible; CentroVIASWishlistSync/1.0)',
      },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      throw new Error(`Amazon wishlist request failed with HTTP ${response.status}.`);
    }

    let payload;
    try {
      payload = await response.json();
    } catch (_error) {
      throw new Error('Amazon wishlist response was not valid JSON.');
    }
    const rows = payload?.result?.displayableRegistryProducts;
    if (!payload?.success || !Array.isArray(rows)) {
      throw new Error(
        payload?.errorMessage || 'Amazon returned an invalid wishlist response.',
      );
    }

    for (const row of rows) {
      if (!row || typeof row !== 'object') {
        throw new Error('Amazon returned an invalid wishlist item.');
      }
      const itemId = typeof row.itemId === 'string' ? row.itemId.trim() : '';
      if (!itemId) {
        throw new Error('Amazon returned a wishlist item without an item ID.');
      }
      if (seenItemIds.has(itemId)) continue;
      seenItemIds.add(itemId);

      if (isPurchased(row)) continue;
      products.push(normalizeProduct(row));
      if (products.length === DISPLAY_LIMIT) return products;
    }

    const nextPageToken = payload.result.nextPageToken;
    if (!nextPageToken) return products;
    if (typeof nextPageToken !== 'string' || seenPageTokens.has(nextPageToken)) {
      throw new Error('Amazon wishlist pagination returned an invalid or repeated token.');
    }
    seenPageTokens.add(nextPageToken);
    pageToken = nextPageToken;
  }

  throw new Error(`Amazon wishlist exceeded the ${MAX_PAGES}-page safety limit.`);
}

export async function syncWishlist(
  env,
  { fetchImpl = fetch, now = () => new Date() } = {},
) {
  if (!env.DB) throw new Error('Wishlist sync is missing the D1 database binding.');

  const products = await fetchWishlistProducts(env.WISHLIST_REGISTRY_ID, {
    fetchImpl,
  });
  const syncedAt = now().toISOString();
  const statements = [
    env.DB.prepare('DELETE FROM wishlist_products'),
    ...products.map((product, index) =>
      env.DB
        .prepare(
          `INSERT INTO wishlist_products
             (position, item_id, asin, name, image_url, price, amazon_url, last_synced_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          index + 1,
          product.itemId,
          product.asin,
          product.name,
          product.imageUrl,
          product.price,
          product.amazonUrl,
          syncedAt,
        ),
    ),
  ];

  await env.DB.batch(statements);
  console.log(`Synchronized ${products.length} Amazon wishlist products.`);
  return products;
}

export default {
  scheduled(_controller, env, context) {
    context.waitUntil(
      syncWishlist(env).catch((error) => {
        console.error(
          'Amazon wishlist sync failed; retaining the last successful D1 snapshot.',
          error,
        );
        throw error;
      }),
    );
  },
};
