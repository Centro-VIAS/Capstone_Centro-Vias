const { test, expect } = require('@playwright/test');

const pages = [
  {
    id: 'HOME',
    title: 'Centro VIAS | Inicio',
    path: '/',
  },
  {
    id: 'TEAM',
    title: 'Centro VIAS | Conoce al Equipo',
    path: '/Meet-The-Team-Page/Meet-The-Team-Page.html',
  },
  {
    id: 'ACTIVITIES',
    title: 'Centro VIAS | Actividades',
    path: '/Activites-Page/Activites.html',
  },
  {
    id: 'DONATIONS',
    title: 'Centro VIAS – Donaciones',
    path: '/Donations-Page/Donations-Page.html',
  },
  {
    id: 'CONTACT',
    title: 'Centro VIAS | Contacto y Admisiones',
    path: '/Contact-Admission-Page/Contact-Admissions-Page.html',
  },
  {
    id: 'ADMIN-LOGIN',
    title: 'Centro VIAS – Inicio de sesión de administrador',
    path: '/Admin-Login/Admin-Login.html',
  },
];

const viewportWidths = [320, 375, 768, 1024, 1440];

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.hostname !== '127.0.0.1') {
      return route.abort();
    }
    if (['/api/team', '/api/photos', '/api/photo'].includes(requestUrl.pathname)) {
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: '{}',
      });
    }
    return route.continue();
  });
});

for (const pageCase of pages) {
  test(`[PUB-LOAD-${pageCase.id}] ${pageCase.title} loads`, async ({ page }) => {
    await page.goto(pageCase.path, { waitUntil: 'domcontentloaded' });

    await expect(page).toHaveTitle(pageCase.title);
    await expect(page.locator('main h1').first()).toBeVisible();
  });
}

test('[ROUTING-ADMIN-CANONICAL-001] Canonical admin route loads its page and assets', async ({ page }) => {
  const assetStatuses = new Map();
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (path.startsWith('/Admin-Login/') || path === '/Images/cropped-logo.png') {
      assetStatuses.set(path, response.status());
    }
  });

  const response = await page.goto('/Admin-Login/');
  expect(response.status()).toBe(200);
  expect(page.url()).toMatch(/\/Admin-Login\/$/);
  await expect(page.getByRole('heading', { name: 'Inicio de sesión de administrador' })).toBeVisible();
  await expect(page.locator('#loginForm')).toBeVisible();
  expect(assetStatuses.get('/Admin-Login/Admin-Login.css')).toBe(200);
  expect(assetStatuses.get('/Admin-Login/Admin-Login.js')).toBe(200);
  expect(assetStatuses.get('/Images/cropped-logo.png')).toBe(200);
});

test('[ROUTING-404-001] Lowercase admin and unknown routes return the branded 404', async ({ page }) => {
  for (const path of ['/admin-login/', '/route-that-does-not-exist/']) {
    const response = await page.goto(path);
    expect(response.status()).toBe(404);
    await expect(page).toHaveTitle('Centro VIAS | Página no encontrada');
    await expect(page.getByRole('heading', { name: 'Página no encontrada' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/');
    expect(
      await page.locator('.brand img').evaluate((image) => image.naturalWidth > 0),
    ).toBe(true);
  }
});

test('[DONATIONS-IMPACT-STORIES-001] Additional impact stories and the ATH Móvil tutorial render', async ({ page }) => {
  const storyId = '123e4567-e89b-12d3-a456-426614174000';
  const storyQuote = 'Compartir en comunidad nos ayuda a crecer.';
  await page.route('**/api/site-content', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        content: {
          'donations.impactStories': JSON.stringify([
            { id: storyId, quote: storyQuote, author: 'Familia VIAS' },
          ]),
        },
      }),
    }),
  );
  await page.route('**/api/photos', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        [`donations-story-${storyId}`]: {
          path: 'Images/photos/impact-story.png',
          alt: 'Foto de la historia de impacto de Familia VIAS',
        },
      }),
    }),
  );
  await page.goto('/Donations-Page/Donations-Page.html');

  const story = page.locator('.impact-story-extra');
  await expect(story).toContainText(storyQuote);
  await expect(story).toContainText('Familia VIAS');
  await expect(story.locator('[data-photo-slot]')).toHaveClass(/has-photo/);
  await expect(story.locator('img')).toHaveCSS('object-fit', 'cover');
  const tutorial = page.locator('.donation-tutorial-video');
  const tutorialToggle = page.getByRole('button', {
    name: '¿Cómo donar por ATH Móvil?',
  });
  await expect(tutorialToggle).toBeVisible();
  await expect(tutorialToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(tutorial).toBeHidden();
  await tutorialToggle.click();
  await expect(tutorialToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(tutorial).toBeVisible();
  await expect(tutorial).toHaveAttribute('controls', '');
  await expect(tutorial.locator('source')).toHaveAttribute(
    'src',
    '/Images/AThTutorial.mp4',
  );
  await expect(
    page.locator('a[href^="https://athmovil.blob.core.windows.net/"]'),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Cerrar tutorial' }).click();
  await expect(tutorial).toBeHidden();
  await expect(tutorialToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: 'Añadir otra historia' })).toHaveCount(0);
});

test('[DONATIONS-WISHLIST-001] Amazon wishlist products render as linked images only', async ({ page }) => {
  const wishlistResponsePromise = page.waitForResponse((response) =>
    response.url().endsWith('/api/wishlist'),
  );
  await page.goto('/Donations-Page/Donations-Page.html');
  const wishlistResponse = await wishlistResponsePromise;
  expect(wishlistResponse.status()).toBe(200);

  const products = page.locator('.wishlist-product');
  await expect(products).toHaveCount(4);
  const wishlistGrid = page.locator('.wishlist-items');
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const columnCount = await wishlistGrid.evaluate((grid) =>
      getComputedStyle(grid).gridTemplateColumns.split(/\s+/).length,
    );
    expect(columnCount).toBe(2);
  }
  await expect(products.nth(0).locator('img')).toHaveAttribute(
    'src',
    'https://m.media-amazon.com/images/I/test-product-1.jpg',
  );
  await expect(products.nth(0).locator('img')).toHaveAttribute(
    'alt',
    'Artículo de prueba 1',
  );
  await expect(products.nth(0).locator('a')).toHaveAttribute(
    'href',
    'https://www.amazon.com/dp/B000000001',
  );
  await expect(products.nth(0).locator('a')).toHaveAttribute(
    'aria-label',
    'Comprar Artículo de prueba 1 en Amazon',
  );
  await expect(products.nth(0).locator('a')).toHaveAttribute('target', '_blank');
  await expect(products.nth(0)).toHaveText('');
  await expect(products.nth(1).locator('img')).toHaveAttribute(
    'alt',
    'Artículo de prueba 2',
  );
  await expect(page.getByRole('link', { name: 'Ver lista de deseos ↗' })).toHaveAttribute(
    'href',
    'https://www.amazon.com/registries/gl/guest-view/39VQICK40TPQM?language=en-US',
  );
});

test('[ACTIVITY-CAROUSEL-EMPTY-001] Activity carousel shows a disabled empty state', async ({ page }) => {
  await page.route('**/api/photos', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{}',
    }),
  );
  await page.goto('/Activites-Page/Activites.html');

  const gallery = page.locator('[data-activity-gallery="activities-cooking"]');
  await expect(page.locator('[data-admin-activity-panel]')).toBeHidden();
  await expect(gallery.locator('.activity-gallery-navigation')).toBeVisible();
  await expect(gallery.locator('.gallery-position')).toHaveText('Sin fotos');
  await expect(gallery.getByRole('button', { name: 'Foto siguiente' })).toBeDisabled();
  await expect(gallery).toContainText('Aún no hay fotos de cocina en grupo');
});

test('[ACTIVITY-PUBLIC-001] Saved activities render on the public activity page', async ({ page }) => {
  const activity = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    label: 'Explorar',
    title: 'Taller de jardinería',
    description: 'Sembrar y cuidar plantas en grupo.',
    details: 'Cada persona puede escoger una planta.',
  };
  await page.route('**/api/site-content', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        content: {
          [`activities.item.${activity.id}`]: JSON.stringify(activity),
        },
      }),
    }),
  );
  await page.goto('/Activites-Page/Activites.html');

  const gallery = page.locator(`[data-activity-gallery="activity-${activity.id}"]`);
  await expect(gallery).toBeVisible();
  await expect(page.locator('.story-list')).toContainText(activity.title);
  await expect(page.locator('.activity-grid')).not.toContainText(activity.title);
  await expect(gallery).toContainText(`Aún no hay fotos de ${activity.title}`);
  await expect(
    page.locator(`[data-activity-photo-admin="activity-${activity.id}"]`),
  ).toBeHidden();
  await expect(
    page.locator('.activity-story').filter({ has: gallery }).locator('[data-activity-management]'),
  ).toBeHidden();
});

test('[ACTIVITY-ADMIN-PANEL-001] Activity management controls appear only in the lower story section', async ({ page }) => {
  await page.route('**/api/session', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ authenticated: true }),
    }),
  );
  await page.goto('/Activites-Page/Activites.html');

  await expect(page.locator('.activity-grid [data-activity-management]')).toHaveCount(0);
  await expect(page.locator('.story-list [data-activity-management]').first()).toBeVisible();
  await expect(page.locator('[data-admin-activity-panel]')).toBeVisible();
  expect(
    await page.locator('.story-list').evaluate((stories) =>
      stories.compareDocumentPosition(document.querySelector('[data-admin-activity-panel]')) &
      Node.DOCUMENT_POSITION_FOLLOWING,
    ),
  ).toBeTruthy();
});

test('[ACTIVITY-CAROUSEL-001] Activity gallery switches photos and shows accessible position', async ({ page }) => {
  await page.route('**/api/photos', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        'activities-cooking': [
          { id: 'photo-one', path: 'Images/photos/one.jpg', alt: 'Primera foto' },
          { id: 'photo-two', path: 'Images/photos/two.jpg', alt: 'Segunda foto' },
        ],
      }),
    }),
  );
  await page.goto('/Activites-Page/Activites.html');

  const gallery = page.locator('[data-activity-gallery="activities-cooking"]');
  await expect(page.locator('[data-activity-photo-admin]')).toHaveCount(4);
  await expect(page.locator('[data-activity-photo-admin]').first()).toBeHidden();
  await expect(gallery.locator('img')).toHaveAttribute('alt', 'Primera foto');
  await expect(gallery.locator('.gallery-position')).toHaveText('1 de 2');
  await gallery.getByRole('button', { name: 'Foto siguiente' }).click();
  await expect(gallery.locator('img')).toHaveAttribute('alt', 'Segunda foto');
  await expect(gallery.locator('.gallery-position')).toHaveText('2 de 2');
});

const homepageNavigation = [
  {
    id: 'TEAM',
    label: 'Equipo',
    path: pages.find((item) => item.id === 'TEAM').path,
  },
  {
    id: 'ACTIVITIES',
    label: 'Actividades',
    path: pages.find((item) => item.id === 'ACTIVITIES').path,
  },
  {
    id: 'DONATIONS',
    label: 'Donaciones',
    path: pages.find((item) => item.id === 'DONATIONS').path,
  },
  {
    id: 'CONTACT',
    label: 'Contacto',
    path: pages.find((item) => item.id === 'CONTACT').path,
  },
];

for (const link of homepageNavigation) {
  test(`[NAV-${link.id}] Homepage navigation opens ${link.label}`, async ({ page }) => {
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: link.label }).click();

    await expect(page).toHaveURL(link.path.replace(/\.html$/, ''));
    await expect(page.locator('main h1').first()).toBeVisible();
  });
}

for (const pageCase of pages) {
  for (const width of viewportWidths) {
    test(`[RESP-${pageCase.id}-${width}] ${pageCase.title} fits a ${width}px viewport`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(pageCase.path, { waitUntil: 'domcontentloaded' });

      const layout = await page.evaluate(() => {
        const viewportWidth = document.documentElement.clientWidth;
        const overflowingElements = [...document.querySelectorAll('body *')]
          .map((element) => {
            const rect = element.getBoundingClientRect();
            return {
              tag: element.tagName.toLowerCase(),
              id: element.id,
              className: typeof element.className === 'string' ? element.className : '',
              left: Math.round(rect.left),
              right: Math.round(rect.right),
              width: Math.round(rect.width),
              scrollWidth: element.scrollWidth,
              clientWidth: element.clientWidth,
            };
          })
          .filter(
            (element) =>
              element.right > viewportWidth + 1 ||
              element.scrollWidth > element.clientWidth + 1,
          )
          .sort((left, right) => Math.max(right.right, right.scrollWidth) - Math.max(left.right, left.scrollWidth))
          .slice(0, 5);

        return {
          viewportWidth,
          documentWidth: document.documentElement.scrollWidth,
          overflowingElements,
        };
      });

      expect(layout.documentWidth, `horizontal overflow at ${width}px: ${JSON.stringify(layout)}`)
        .toBeLessThanOrEqual(layout.viewportWidth + 1);
      await expect(page.locator('main h1').first()).toBeVisible();
    });
  }
}

test('[CONTACT-FORM-001] Contact page provides a first-party validated submission form', async ({ page }) => {
  test.skip(
    true,
    'Contact & Admissions has external form links only; no first-party contact form or submission endpoint exists.',
  );

  await page.goto(pages.find((item) => item.id === 'CONTACT').path);
});

test('[A11Y-KEYBOARD-001] Contact page skip link is keyboard reachable and usable', async ({ page }) => {
  await page.goto(pages.find((item) => item.id === 'CONTACT').path);
  await page.keyboard.press('Tab');

  const skipLink = page.locator('a.skip');
  await expect(skipLink).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#contenido$/);
  await expect(page.locator('#contenido')).toBeVisible();
});

test('[A11Y-LABELS-001] Public comment and admin login fields have associated labels', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Tu nombre', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Comentario', { exact: true })).toBeVisible();

  await page.goto('/Admin-Login/Admin-Login.html');
  await expect(page.getByLabel('Correo electrónico')).toBeVisible();
  await expect(page.getByLabel('Contraseña', { exact: true })).toBeVisible();
});

test('[COMMENT-VALIDATION-001] Public message form requires name and message', async ({ page }) => {
  await page.goto('/');

  const name = page.getByLabel('Tu nombre');
  const message = page.getByLabel('Comentario', { exact: true });
  await expect(name).toHaveAttribute('required', '');
  await expect(message).toHaveAttribute('required', '');
  await expect(name).toHaveAttribute('maxlength', '80');
  await expect(message).toHaveAttribute('maxlength', '2000');

  const formIsValid = await page.locator('#review-form').evaluate((form) => form.checkValidity());
  expect(formIsValid).toBe(false);
});

test('[COMMENT-SUCCESS-STORAGE-001] Isolated comment is stored in the local Cloudflare D1 binding', async ({ page }) => {
  const runMarker = process.env.CV_TEST_RUN_ID;
  const messageText = `ABET 8(c) local storage check ${runMarker}`;
  await page.setExtraHTTPHeaders({ 'cf-connecting-ip': '198.51.100.61' });
  await page.goto('/');

  await page.getByLabel('Tu nombre', { exact: true }).fill(`ABET Test ${runMarker}`);
  await page.getByLabel('Comentario', { exact: true }).fill(messageText);
  await page.getByRole('button', { name: 'Enviar para revisión' }).click();
  await expect(page.locator('#review-form-status')).toContainText('se envió al equipo para revisión');

  await page.goto('/Admin-Login/Admin-Login.html');
  await page.getByLabel('Correo electrónico').fill(process.env.CV_TEST_ADMIN_EMAIL);
  await page.getByLabel('Contraseña', { exact: true }).fill(process.env.CV_TEST_ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/\/Admin-Login\/dashboard$/);

  const pendingMessages = await page.evaluate(async () => {
    const response = await fetch('/api/admin/reviews?status=pending');
    return response.json();
  });
  expect(pendingMessages.reviews).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ message: messageText }),
    ]),
  );
});
