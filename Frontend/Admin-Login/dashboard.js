async function verifySession() {
  const response = await fetch('/api/session', { credentials: 'same-origin' });
  if (!response.ok) {
    window.location.replace('/Admin-Login/Admin-Login.html');
    return false;
  }
  return true;
}

const reviewQueue = document.getElementById('review-queue');
const reviewQueueStatus = document.getElementById('review-queue-status');
const siteContentForm = document.getElementById('site-content-form');
const siteContentGroups = document.getElementById('site-content-groups');
const siteContentStatus = document.getElementById('site-content-status');
let originalSiteContent = {};
const contentGroupLabels = {
  shared: 'Información compartida',
  home: 'Página de inicio',
  team: 'Página de equipo',
  activities: 'Página de actividades',
  donations: 'Página de donaciones',
  contact: 'Página de contacto y admisiones',
};

function createPendingReview(review) {
  const article = document.createElement('article');
  article.className = 'pending-review';

  const metadata = document.createElement('div');
  metadata.className = 'pending-review-meta';

  const author = document.createElement('strong');
  author.textContent = review.authorName;

  const date = document.createElement('time');
  const submittedAt = new Date(Number(review.submittedAt));
  if (!Number.isNaN(submittedAt.getTime())) {
    date.dateTime = submittedAt.toISOString();
    date.textContent = submittedAt.toLocaleString('es-PR');
  }

  const message = document.createElement('p');
  message.className = 'pending-review-message';
  message.textContent = review.message;

  const actions = document.createElement('div');
  actions.className = 'pending-review-actions';
  const approveButton = document.createElement('button');
  approveButton.className = 'btn';
  approveButton.type = 'button';
  approveButton.textContent = 'Aprobar';
  approveButton.setAttribute(
    'aria-label',
    `Aprobar comentario de ${review.authorName}`,
  );
  const rejectButton = document.createElement('button');
  rejectButton.className = 'btn o';
  rejectButton.type = 'button';
  rejectButton.textContent = 'Rechazar';
  rejectButton.setAttribute(
    'aria-label',
    `Rechazar comentario de ${review.authorName}`,
  );

  approveButton.addEventListener('click', () =>
    moderateReview(review.id, 'approved', article),
  );
  rejectButton.addEventListener('click', () =>
    moderateReview(review.id, 'rejected', article),
  );

  metadata.append(author, date);
  actions.append(approveButton, rejectButton);
  article.append(metadata, message, actions);
  return article;
}

async function loadPendingReviews() {
  reviewQueueStatus.textContent = 'Cargando comentarios pendientes...';
  reviewQueueStatus.classList.remove('moderation-error');
  try {
    const response = await fetch('/api/admin/reviews', {
      credentials: 'same-origin',
    });
    const result = await response.json();
    if (!response.ok || !Array.isArray(result.reviews)) {
      throw new Error(result.error || 'No se pudieron cargar los comentarios.');
    }

    reviewQueue.replaceChildren(...result.reviews.map(createPendingReview));
    reviewQueueStatus.textContent = result.reviews.length
      ? `${result.reviews.length} comentario(s) pendiente(s).`
      : 'No hay comentarios pendientes.';
  } catch (error) {
    console.error('Could not load pending comments:', error);
    reviewQueueStatus.textContent =
      error.message || 'No se pudieron cargar los comentarios pendientes.';
    reviewQueueStatus.classList.add('moderation-error');
  }
}

async function moderateReview(id, status, article) {
  const buttons = article.querySelectorAll('button');
  buttons.forEach((button) => {
    button.disabled = true;
  });
  reviewQueueStatus.classList.remove('moderation-error');

  try {
    const response = await fetch('/api/admin/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ id, status }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || 'No se pudo guardar la decisión.');
    }

    article.remove();
    reviewQueueStatus.textContent = reviewQueue.children.length
      ? 'La decisión se guardó. Quedan comentarios pendientes.'
      : 'La decisión se guardó. No hay comentarios pendientes.';
  } catch (error) {
    console.error('Could not moderate comment:', error);
    reviewQueueStatus.textContent =
      error.message || 'No se pudo guardar la decisión.';
    reviewQueueStatus.classList.add('moderation-error');
    buttons.forEach((button) => {
      button.disabled = false;
    });
  }
}

function renderContentFields(content) {
  originalSiteContent = {};
  const groups = new Map();
  for (const field of window.SITE_CONTENT_FIELDS) {
    if (!groups.has(field.group)) groups.set(field.group, []);
    groups.get(field.group).push(field);
  }

  for (const [group, fields] of groups) {
    const details = document.createElement('details');
    details.className = 'site-content-group';
    details.open = group === 'shared';

    const heading = document.createElement('summary');
    heading.textContent = contentGroupLabels[group];
    details.appendChild(heading);

    const fieldGrid = document.createElement('div');
    fieldGrid.className = 'site-content-fields';
    for (const field of fields) {
      const label = document.createElement('label');
      label.className = 'site-content-field';
      label.textContent = field.label;

      const input =
        field.type === 'textarea'
          ? document.createElement('textarea')
          : document.createElement('input');
      if (input instanceof HTMLInputElement) input.type = field.type;
      input.name = field.key;
      input.maxLength = 4000;
      input.value = content[field.key] ?? field.value;
      originalSiteContent[field.key] = input.value;
      label.appendChild(input);
      fieldGrid.appendChild(label);
    }

    details.appendChild(fieldGrid);
    siteContentGroups.appendChild(details);
  }

  siteContentForm.hidden = false;
  siteContentStatus.textContent =
    'Edita los campos y guarda para publicar los cambios de inmediato.';
}

async function loadSiteContent() {
  siteContentStatus.classList.remove('moderation-error');
  try {
    const response = await fetch('/api/admin/site-content', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const result = await response.json();
    if (!response.ok || !result.content) {
      throw new Error(result.error || 'No se pudo cargar el contenido.');
    }
    renderContentFields(result.content);
  } catch (error) {
    console.error('Could not load editable site content:', error);
    siteContentStatus.textContent =
      error.message || 'No se pudo cargar el contenido del sitio.';
    siteContentStatus.classList.add('moderation-error');
  }
}

siteContentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submitButton = siteContentForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  siteContentStatus.textContent = 'Guardando cambios...';
  siteContentStatus.classList.remove('moderation-error');

  const content = Object.fromEntries(
    Array.from(new FormData(siteContentForm).entries()).filter(
      ([key, value]) => value !== originalSiteContent[key],
    ),
  );
  if (Object.keys(content).length === 0) {
    siteContentStatus.textContent = 'No hay cambios para guardar.';
    submitButton.disabled = false;
    return;
  }

  try {
    const response = await fetch('/api/admin/site-content', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ content }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || 'No se pudieron guardar los cambios.');
    }
    Object.assign(originalSiteContent, content);
    siteContentStatus.textContent =
      'Cambios guardados. Se mostrarán en las páginas al recargarlas.';
  } catch (error) {
    console.error('Could not save editable site content:', error);
    siteContentStatus.textContent =
      error.message || 'No se pudieron guardar los cambios.';
    siteContentStatus.classList.add('moderation-error');
  } finally {
    submitButton.disabled = false;
  }
});

document.getElementById('logoutButton').addEventListener('click', async function () {
  await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' });
  window.location.replace('/Admin-Login/Admin-Login.html');
});

verifySession().then((authenticated) => {
  if (authenticated) {
    loadPendingReviews();
    loadSiteContent();
  }
});
