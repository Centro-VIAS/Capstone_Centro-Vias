const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.hostname !== '127.0.0.1') {
      return route.abort();
    }
    return route.continue();
  });
});

async function signIn(page) {
  await page.goto('/Admin-Login/Admin-Login.html');
  await page.getByLabel('Correo electrónico').fill(process.env.CV_TEST_ADMIN_EMAIL);
  await page.getByLabel('Contraseña', { exact: true }).fill(process.env.CV_TEST_ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page).toHaveURL(/\/Admin-Login\/dashboard$/);
}

test('[DONATIONS-IMPACT-STORIES-ADMIN-001] Admin can add an impact story on Donations', async ({ page }) => {
  await signIn(page);

  const donationsGroup = page.locator('.site-content-group-donations');
  await donationsGroup.locator('summary').click();
  await expect(
    donationsGroup.getByText('Historias de impacto adicionales'),
  ).toHaveCount(0);

  await page.goto('/Donations-Page/Donations-Page.html');
  await page.getByRole('button', { name: 'Añadir otra historia' }).click();
  const storyForm = page.locator('#impact-story-form');
  await storyForm.locator('[name="quote"]').fill('Compartimos nuevas experiencias.');
  await storyForm.locator('[name="author"]').fill('Una familia');
  await storyForm.getByRole('button', { name: 'Guardar historia' }).click();
  await expect(page.locator('.impact-story-extra')).toContainText(
    'Compartimos nuevas experiencias.',
  );

  const stories = await page.evaluate(async () => {
    const response = await fetch('/api/admin/site-content', {
      credentials: 'same-origin',
    });
    const result = await response.json();
    return JSON.parse(result.content['donations.impactStories']);
  });
  expect(stories).toHaveLength(1);
  expect(stories[0]).toMatchObject({
    quote: 'Compartimos nuevas experiencias.',
    author: 'Una familia',
  });
});

test('[AUTH-UNAUTHORIZED-001] Protected dashboard and admin APIs reject unauthenticated access', async ({ page }) => {
  const protectedRequests = [
    { method: 'get', path: '/api/session' },
    { method: 'get', path: '/api/admin/site-content' },
    { method: 'get', path: '/api/admin/photos/remove' },
    { method: 'post', path: '/api/admin/photos/upload' },
    { method: 'post', path: '/api/admin/site-content' },
    { method: 'post', path: '/api/admin/forms/save' },
  ];

  for (const request of protectedRequests) {
    const response = await page.request[request.method](request.path);
    expect(response.status(), request.path).toBe(401);
  }

  await page.goto('/Admin-Login/dashboard.html');
  await expect(page).toHaveURL(/\/Admin-Login\/Admin-Login$/);
});

test('[AUTH-INVALID-001] Invalid administrator credentials are rejected', async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'cf-connecting-ip': '198.51.100.62' });
  await page.goto('/Admin-Login/Admin-Login.html');
  await page.getByLabel('Correo electrónico').fill(process.env.CV_TEST_ADMIN_EMAIL);
  await page.getByLabel('Contraseña', { exact: true }).fill(`${process.env.CV_TEST_ADMIN_PASSWORD}-invalid`);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();

  await expect(page.locator('#loginError')).toBeVisible();
  await expect(page.locator('#loginError')).toContainText('incorrectos');
  await expect(page).toHaveURL(/\/Admin-Login\/Admin-Login$/);
});

test('[AUTH-VALID-SESSION-001] Generated test administrator can sign in and retain session after refresh', async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Panel administrativo' })).toBeVisible();

  await page.reload();
  await expect(page).toHaveURL(/\/Admin-Login\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Panel administrativo' })).toBeVisible();

  const session = await page.evaluate(async () => {
    const response = await fetch('/api/session');
    return { status: response.status, body: await response.json() };
  });
  expect(session).toEqual({ status: 200, body: { authenticated: true } });
});

test('[AUTH-LOGOUT-001] Logout clears the local session and protects the dashboard again', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/Admin-Login\/Admin-Login$/);

  const sessionStatus = await page.evaluate(async () => (await fetch('/api/session')).status);
  expect(sessionStatus).toBe(401);
  await page.goto('/Admin-Login/dashboard.html');
  await expect(page).toHaveURL(/\/Admin-Login\/Admin-Login$/);
});

test('[AUTH-RATE-LIMIT-001] Sixth failed login attempt is rate limited', async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'cf-connecting-ip': '198.51.100.63' });
  await page.goto('/');

  const attempts = await page.evaluate(async ({ email, runId }) => {
    const statuses = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: `invalid-${runId}` }),
      });
      statuses.push(response.status);
    }
    return statuses;
  }, {
    email: `unknown-${process.env.CV_TEST_RUN_ID}@example.test`,
    runId: process.env.CV_TEST_RUN_ID,
  });

  expect(attempts.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
  expect(attempts[5]).toBe(429);
});

test('[AUTH-COMMENT-RATE-001] Repeated public message is rejected during the cooldown', async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'cf-connecting-ip': '198.51.100.64' });
  await page.goto('/');

  const sendMessage = () => page.evaluate(async (marker) => {
    const response = await fetch('/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pageSlug: 'home',
        authorName: 'ABET rate test',
        message: `Rate limit ${marker}`,
      }),
    });
    return response.status;
  }, process.env.CV_TEST_RUN_ID);

  expect(await sendMessage()).toBe(201);
  expect(await sendMessage()).toBe(429);
});

test('[PHOTO-VALIDATION-001] Invalid photo slot, MIME type, and file size are rejected before GitHub writes', async ({ page }) => {
  await signIn(page);

  const validationStatuses = await page.evaluate(async () => {
    async function upload(slot, file) {
      const form = new FormData();
      form.set('slot', slot);
      form.set('file', file);
      const response = await fetch('/api/admin/photos/upload', {
        method: 'POST',
        body: form,
      });
      return response.status;
    }

    return [
      await upload('invalid-slot', new File(['x'], 'image.png', { type: 'image/png' })),
      await upload('home-hero', new File(['not-an-image'], 'file.txt', { type: 'text/plain' })),
      await upload(
        'home-hero',
        new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' }),
      ),
      await upload(
        'activities-cooking',
        new File(['image'], 'activity.png', { type: 'image/png' }),
      ),
      await upload(
        'activity-123e4567-e89b-12d3-a456-426614174000',
        new File(['image'], 'activity.png', { type: 'image/png' }),
      ),
    ];
  });

  expect(validationStatuses).toEqual([400, 400, 400, 400, 400]);
});

test('[ACTIVITY-ADMIN-001] Admin can save a new activity record', async ({ page }) => {
  await signIn(page);

  const activity = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    label: 'Explorar',
    title: `Actividad de prueba ${process.env.CV_TEST_RUN_ID}`,
    description: 'Descripción de prueba de una nueva actividad.',
    details: 'Detalles de prueba.',
  };
  const result = await page.evaluate(async (savedActivity) => {
    const key = `activities.item.${savedActivity.id}`;
    const response = await fetch('/api/admin/site-content', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: { [key]: JSON.stringify(savedActivity) },
      }),
    });
    const body = await response.json();
    const publicContent = await fetch('/api/site-content');
    const contentBody = await publicContent.json();
    return {
      status: response.status,
      body,
      savedRecord: contentBody.content?.[key],
    };
  }, activity);

  expect(result.status).toBe(200);
  expect(result.body).toEqual({ ok: true, saved: 1 });
  expect(JSON.parse(result.savedRecord)).toEqual(activity);
});

test('[FORMS-VALIDATION-001] Unsafe Google Forms URLs are rejected without changing stored links', async ({ page }) => {
  await signIn(page);

  const result = await page.evaluate(async (runId) => {
    const response = await fetch('/api/admin/forms/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'voluntariado',
        name: `ABET test ${runId}`,
        description: 'Isolated automated validation case',
        url: 'javascript:alert(1)',
      }),
    });
    return { status: response.status, body: await response.json() };
  }, process.env.CV_TEST_RUN_ID);

  expect(result.status).toBe(400);
  expect(result.body.error).toContain('Google Forms');
});

test('[FORMS-SAVE-001] Valid Google Forms link can be saved to an isolated GitHub test repository', async ({ page }) => {
  test.skip(
    true,
    'A successful save writes to GitHub; no isolated GitHub test repository/token is configured, so no remote write is attempted.',
  );

  await signIn(page);
});
