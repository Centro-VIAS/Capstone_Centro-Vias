import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchWishlistProducts, syncWishlist } from '../../Backend/workers/wishlist-sync.mjs';

function wishlistItem(itemId, asin, title, qtyPurchased = 0, qtyRequested = 1, price = null) {
  return {
    itemId,
    asin,
    productTitle: title,
    imageUrl: `https://m.media-amazon.com/images/I/${asin}.jpg`,
    displayableProductPrice: price ? { displayString: price } : null,
    qtyPurchased,
    qtyRequested,
  };
}

function apiResponse(products, nextPageToken = null) {
  return new Response(
    JSON.stringify({
      success: true,
      result: {
        displayableRegistryProducts: products,
        nextPageToken,
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

test('fetches ordered, unpurchased products across overlapping pages', async () => {
  const requests = [];
  const fetchImpl = async (url) => {
    requests.push(new URL(url));
    if (requests.length === 1) {
      return apiResponse(
        [
          wishlistItem('already-bought', 'B000000000', 'Purchased item', 1),
          wishlistItem('item-1', 'B000000001', 'First &amp; item', 0, 1, '$19.99'),
          wishlistItem('item-2', 'B000000002', 'Second item'),
          wishlistItem('item-3', 'B000000003', 'Third item'),
        ],
        'cursor-1',
      );
    }

    return apiResponse([
      wishlistItem('item-2', 'B000000002', 'Second item'),
      wishlistItem('item-3', 'B000000003', 'Third item'),
      wishlistItem('item-4', 'B000000004', 'Fourth item'),
    ]);
  };

  const products = await fetchWishlistProducts('39VQICK40TPQM', { fetchImpl });

  assert.deepEqual(
    products.map((product) => product.itemId),
    ['item-1', 'item-2', 'item-3', 'item-4'],
  );
  assert.equal(products[0].name, 'First & item');
  assert.equal(products[0].price, '$19.99');
  assert.equal(products[1].price, null);
  assert.equal(products[0].amazonUrl, 'https://www.amazon.com/dp/B000000001');
  assert.equal(requests.length, 2);
  assert.equal(requests[0].searchParams.get('phaseFilter'), 'UN_PURCHASED');
  assert.equal(requests[1].searchParams.get('pageToken'), 'cursor-1');
});

test('does not infer purchase from missing quantity fields', async () => {
  const products = await fetchWishlistProducts('39VQICK40TPQM', {
    fetchImpl: async () =>
      apiResponse([
        {
          ...wishlistItem('unknown-status', 'B000000001', 'Status unavailable'),
          qtyPurchased: null,
          qtyRequested: null,
        },
      ]),
  });

  assert.equal(products.length, 1);
  assert.equal(products[0].name, 'Status unavailable');
});

test('leaves the D1 snapshot untouched when a later page fails', async () => {
  let batchCalled = false;
  let requestCount = 0;
  const env = {
    WISHLIST_REGISTRY_ID: '39VQICK40TPQM',
    DB: {
      prepare() {
        return { bind() { return this; } };
      },
      async batch() {
        batchCalled = true;
      },
    },
  };

  await assert.rejects(
    syncWishlist(env, {
      fetchImpl: async () => {
        requestCount += 1;
        if (requestCount === 1) {
          return apiResponse(
            [
              wishlistItem('item-1', 'B000000001', 'First item'),
              wishlistItem('item-2', 'B000000002', 'Second item'),
              wishlistItem('item-3', 'B000000003', 'Third item'),
            ],
            'cursor-1',
          );
        }
        return new Response('unavailable', { status: 503 });
      },
    }),
    /HTTP 503/,
  );

  assert.equal(batchCalled, false);
});

test('writes a completed product set in a single D1 batch', async () => {
  let statements;
  const env = {
    WISHLIST_REGISTRY_ID: '39VQICK40TPQM',
    DB: {
      prepare(query) {
        return {
          query,
          bind(...values) {
            return { query, values };
          },
        };
      },
      async batch(queries) {
        statements = queries;
      },
    },
  };

  const products = await syncWishlist(env, {
    now: () => new Date('2026-12-10T00:00:00.000Z'),
    fetchImpl: async () =>
      apiResponse([
        wishlistItem('item-1', 'B000000001', 'First item'),
        wishlistItem('item-2', 'B000000002', 'Second item'),
      ]),
  });

  assert.equal(products.length, 2);
  assert.equal(statements.length, 3);
  assert.match(statements[0].query, /^DELETE FROM wishlist_products/);
  assert.equal(statements[1].values[0], 1);
  assert.equal(statements[1].values[7], '2026-12-10T00:00:00.000Z');
});
