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
const approvedReviewQueue = document.getElementById('approved-review-queue');
const approvedReviewStatus = document.getElementById('approved-reviews-status');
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
const contentGroupDescriptions = {
  shared: 'Estos datos pueden aparecer en varias páginas del sitio.',
  home: 'Estos campos solo editan el contenido de la página de inicio.',
  team: 'Estos campos solo editan el contenido de la página del equipo.',
  activities: 'Estos campos solo editan el contenido de la página de actividades.',
  donations: 'Estos campos solo editan el contenido de la página de donaciones.',
  contact:
    'Estos campos solo editan el contenido de la página de contacto y admisiones.',
};
const MAX_APPLICATION_OPTIONS = 20;
const LEGACY_APPLICATION_DESCRIPTION =
  'Una oración sobre lo que pide el formulario, para que las familias sepan qué preparar.';

function createApplicationOptionsEditor(field, currentValue) {
  const editor = document.createElement('div');
  editor.className = 'site-content-field site-content-field-wide';

  const heading = document.createElement('strong');
  heading.textContent = field.label;
  const help = document.createElement('span');
  help.className = 'mut';
  help.textContent =
    'Añade categorías o rangos de edad. El público solo verá esta sección cuando haya al menos una opción completa guardada.';

  const list = document.createElement('div');
  list.className = 'application-option-editor-list';
  const serialized = document.createElement('input');
  serialized.type = 'hidden';
  serialized.name = field.key;
  serialized.value = '[]';

  const addButton = document.createElement('button');
  addButton.className = 'btn o';
  addButton.type = 'button';
  addButton.textContent = 'Añadir opción';

  let options = [];
  try {
    const parsed = JSON.parse(currentValue || '[]');
    if (Array.isArray(parsed)) {
      options = parsed
        .filter(
          (option) =>
            option &&
            typeof option.label === 'string' &&
            typeof option.url === 'string',
        )
        .slice(0, MAX_APPLICATION_OPTIONS);
    }
  } catch (error) {
    console.error('Could not parse saved application form options:', error);
  }

  function updateSerializedValue() {
    serialized.value = JSON.stringify(
      Array.from(list.querySelectorAll('.application-option-editor-row')).map(
        (row) => ({
          label: row.querySelector('[data-option-label]').value.trim(),
          url: row.querySelector('[data-option-url]').value.trim(),
        }),
      ),
    );
    addButton.disabled = list.children.length >= MAX_APPLICATION_OPTIONS;
  }

  function addOption(option = {}) {
    const row = document.createElement('div');
    row.className = 'application-option-editor-row';

    const label = document.createElement('label');
    label.textContent = 'Etiqueta (por ejemplo, rango de edad)';
    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.maxLength = 120;
    labelInput.required = true;
    labelInput.placeholder = 'Ej.: 21 a 35 años';
    labelInput.value = option.label || '';
    labelInput.dataset.optionLabel = 'true';
    label.appendChild(labelInput);

    const url = document.createElement('label');
    url.textContent = 'Enlace del formulario';
    const urlInput = document.createElement('input');
    urlInput.type = 'url';
    urlInput.maxLength = 1000;
    urlInput.required = true;
    urlInput.placeholder = 'https://...';
    urlInput.value = option.url || '';
    urlInput.dataset.optionUrl = 'true';
    url.appendChild(urlInput);

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'btn o';
    removeButton.textContent = 'Eliminar';
    removeButton.setAttribute('aria-label', 'Eliminar esta opción');
    removeButton.addEventListener('click', () => {
      row.remove();
      updateSerializedValue();
    });

    labelInput.addEventListener('input', updateSerializedValue);
    urlInput.addEventListener('input', updateSerializedValue);
    row.append(label, url, removeButton);
    list.appendChild(row);
    updateSerializedValue();
  }

  options.forEach(addOption);
  addButton.addEventListener('click', () => addOption());
  editor.append(heading, help, list, addButton, serialized);
  return editor;
}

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
    moderateReview(review, 'approved', article),
  );
  rejectButton.addEventListener('click', () =>
    moderateReview(review, 'rejected', article),
  );

  metadata.append(author, date);
  actions.append(approveButton, rejectButton);
  article.append(metadata, message, actions);
  return article;
}

function createApprovedReview(review) {
  const article = document.createElement('article');
  article.className = 'approved-review';

  const metadata = document.createElement('div');
  metadata.className = 'approved-review-meta';

  const author = document.createElement('strong');
  author.textContent = review.authorName;

  const date = document.createElement('time');
  const submittedAt = new Date(Number(review.submittedAt));
  if (!Number.isNaN(submittedAt.getTime())) {
    date.dateTime = submittedAt.toISOString();
    date.textContent = submittedAt.toLocaleString('es-PR');
  }

  const message = document.createElement('p');
  message.className = 'approved-review-message';
  message.textContent = review.message;

  const actions = document.createElement('div');
  actions.className = 'approved-review-actions';
  const deleteButton = document.createElement('button');
  deleteButton.className = 'btn o';
  deleteButton.type = 'button';
  deleteButton.textContent = 'Eliminar permanentemente';
  deleteButton.setAttribute(
    'aria-label',
    `Eliminar permanentemente el comentario de ${review.authorName}`,
  );
  deleteButton.addEventListener('click', () =>
    deleteApprovedReview(review.id, review.authorName, article),
  );

  metadata.append(author, date);
  actions.append(deleteButton);
  article.append(metadata, message, actions);
  return article;
}

async function loadCommentQueues() {
  reviewQueueStatus.textContent = 'Cargando comentarios pendientes...';
  reviewQueueStatus.classList.remove('moderation-error');
  approvedReviewStatus.textContent = 'Cargando comentarios aprobados...';
  approvedReviewStatus.classList.remove('moderation-error');
  try {
    const response = await fetch('/api/admin/reviews', {
      credentials: 'same-origin',
    });
    const result = await response.json();
    if (
      !response.ok ||
      !Array.isArray(result.reviews) ||
      !Array.isArray(result.approvedReviews)
    ) {
      throw new Error(result.error || 'No se pudieron cargar los comentarios.');
    }

    reviewQueue.replaceChildren(...result.reviews.map(createPendingReview));
    reviewQueueStatus.textContent = result.reviews.length
      ? `${result.reviews.length} comentario(s) pendiente(s).`
      : 'No hay comentarios pendientes.';
    approvedReviewQueue.replaceChildren(
      ...result.approvedReviews.map(createApprovedReview),
    );
    approvedReviewStatus.textContent = result.approvedReviews.length
      ? `${result.approvedReviews.length} comentario(s) aprobado(s).`
      : 'No hay comentarios aprobados.';
  } catch (error) {
    console.error('Could not load admin comments:', error);
    reviewQueueStatus.textContent =
      error.message || 'No se pudieron cargar los comentarios.';
    reviewQueueStatus.classList.add('moderation-error');
    approvedReviewStatus.textContent =
      error.message || 'No se pudieron cargar los comentarios aprobados.';
    approvedReviewStatus.classList.add('moderation-error');
  }
}

async function moderateReview(review, status, article) {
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
      body: JSON.stringify({ id: review.id, status }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || 'No se pudo guardar la decisión.');
    }

    article.remove();
    await loadCommentQueues();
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

async function deleteApprovedReview(id, authorName, article) {
  if (
    !window.confirm(
      `¿Eliminar permanentemente el comentario de ${authorName}? Esta acción no se puede deshacer.`,
    )
  ) {
    return;
  }

  const deleteButton = article.querySelector('button');
  deleteButton.disabled = true;
  approvedReviewStatus.classList.remove('moderation-error');

  try {
    const response = await fetch('/api/admin/reviews', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ id }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || 'No se pudo eliminar el comentario.');
    }

    article.remove();
    approvedReviewStatus.textContent = approvedReviewQueue.children.length
      ? 'Comentario eliminado. Quedan comentarios aprobados.'
      : 'Comentario eliminado. No hay comentarios aprobados.';
  } catch (error) {
    console.error('Could not delete approved comment:', error);
    approvedReviewStatus.textContent =
      error.message || 'No se pudo eliminar el comentario.';
    approvedReviewStatus.classList.add('moderation-error');
    deleteButton.disabled = false;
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
    details.className = `site-content-group site-content-group-${group}`;
    details.open = group === 'shared';

    const heading = document.createElement('summary');
    const headingLabel = document.createElement('span');
    headingLabel.textContent = contentGroupLabels[group];
    const fieldCount = document.createElement('span');
    fieldCount.className = 'site-content-group-count';
    fieldCount.textContent = `${fields.length} campos`;
    heading.append(headingLabel, fieldCount);
    details.appendChild(heading);

    const description = document.createElement('p');
    description.className = 'site-content-group-description';
    description.textContent = contentGroupDescriptions[group];
    details.appendChild(description);

    const fieldGrid = document.createElement('div');
    fieldGrid.className = 'site-content-fields';
    for (const field of fields) {
      if (field.type === 'application-options') {
        const optionsEditor = createApplicationOptionsEditor(
          field,
          content[field.key] ?? field.value,
        );
        const serialized = optionsEditor.querySelector(
          'input[type="hidden"]',
        );
        originalSiteContent[field.key] = serialized.value;
        fieldGrid.appendChild(optionsEditor);
        continue;
      }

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
      const savedValue = content[field.key];
      input.value =
        field.key === 'contact.applicationDescription' &&
        savedValue === LEGACY_APPLICATION_DESCRIPTION
          ? field.value
          : savedValue ?? field.value;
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
    loadCommentQueues();
    loadSiteContent();
  }
});
