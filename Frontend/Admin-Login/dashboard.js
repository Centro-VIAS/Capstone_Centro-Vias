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
const reviewQueueRefresh = document.getElementById('review-queue-refresh');
const approvedReviewList = document.getElementById('approved-review-list');
const approvedReviewStatus = document.getElementById('approved-review-status');
const approvedReviewRefresh = document.getElementById('approved-review-refresh');
const siteContentForm = document.getElementById('site-content-form');
const siteContentGroups = document.getElementById('site-content-groups');
const siteContentStatus = document.getElementById('site-content-status');
let originalSiteContent = {};
let pendingReviewLoadInProgress = false;
let reviewModerationInProgress = false;
let approvedReviewLoadInProgress = false;
let approvedReviewMutationInProgress = false;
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
const IMPACT_STORY_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let impactStoryEditor = null;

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

function createImpactStoriesEditor(field, currentValue) {
  const editor = document.createElement('div');
  editor.className = 'site-content-field site-content-field-wide';

  const heading = document.createElement('strong');
  heading.textContent = field.label;
  const help = document.createElement('span');
  help.className = 'mut';
  help.textContent =
    'Añade citas y autores. Para subir una foto, abre Donaciones con tu sesión administrativa iniciada.';

  const list = document.createElement('div');
  list.className = 'impact-story-editor-list';
  const serialized = document.createElement('input');
  serialized.type = 'hidden';
  serialized.name = field.key;
  serialized.value = '[]';

  const addButton = document.createElement('button');
  addButton.className = 'btn o';
  addButton.type = 'button';
  addButton.textContent = 'Añadir otra historia';

  let stories = [];
  try {
    const parsed = JSON.parse(currentValue || '[]');
    if (Array.isArray(parsed)) {
      stories = parsed.filter(
        (story) =>
          story &&
          typeof story.id === 'string' &&
          IMPACT_STORY_ID_PATTERN.test(story.id) &&
          typeof story.quote === 'string' &&
          typeof story.author === 'string',
      );
    }
  } catch (error) {
    console.error('Could not parse saved impact stories:', error);
  }

  const knownIds = new Set(stories.map((story) => story.id.toLowerCase()));

  function updateSerializedValue() {
    serialized.value = JSON.stringify(
      Array.from(list.querySelectorAll('.impact-story-editor-row')).map(
        (row) => ({
          id: row.dataset.storyId,
          quote: row.querySelector('[data-story-quote]').value.trim(),
          author: row.querySelector('[data-story-author]').value.trim(),
        }),
      ),
    );
  }

  function addStory(story) {
    const row = document.createElement('div');
    row.className = 'impact-story-editor-row';
    row.dataset.storyId = story.id;

    const quoteLabel = document.createElement('label');
    quoteLabel.textContent = 'Cita';
    const quoteInput = document.createElement('textarea');
    quoteInput.maxLength = 2000;
    quoteInput.required = true;
    quoteInput.value = story.quote;
    quoteInput.dataset.storyQuote = 'true';
    quoteLabel.appendChild(quoteInput);

    const authorLabel = document.createElement('label');
    authorLabel.textContent = 'Autor';
    const authorInput = document.createElement('input');
    authorInput.type = 'text';
    authorInput.maxLength = 200;
    authorInput.required = true;
    authorInput.value = story.author;
    authorInput.dataset.storyAuthor = 'true';
    authorLabel.appendChild(authorInput);

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'btn o';
    removeButton.textContent = 'Eliminar historia';
    removeButton.setAttribute('aria-label', 'Eliminar historia de impacto');
    removeButton.addEventListener('click', () => {
      row.remove();
      updateSerializedValue();
    });

    quoteInput.addEventListener('input', updateSerializedValue);
    authorInput.addEventListener('input', updateSerializedValue);
    row.append(quoteLabel, authorLabel, removeButton);
    list.appendChild(row);
    updateSerializedValue();
  }

  stories.forEach((story) => addStory(story));
  addButton.addEventListener('click', () => {
    const id = crypto.randomUUID();
    knownIds.add(id.toLowerCase());
    addStory({ id, quote: '', author: '' });
  });

  editor.append(heading, help, list, addButton, serialized);
  return {
    element: editor,
    serialized,
    getRemovedPhotoSlots() {
      const currentIds = new Set(
        Array.from(list.querySelectorAll('.impact-story-editor-row')).map(
          (row) => row.dataset.storyId.toLowerCase(),
        ),
      );
      return [...knownIds]
        .filter((id) => !currentIds.has(id))
        .map((id) => `donations-story-${id}`);
    },
  };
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
  const editButton = document.createElement('button');
  editButton.className = 'btn';
  editButton.type = 'button';
  editButton.textContent = 'Editar';
  editButton.setAttribute(
    'aria-label',
    `Editar comentario de ${review.authorName}`,
  );
  editButton.addEventListener('click', () =>
    startApprovedReviewEdit(review, article),
  );

  const deleteButton = document.createElement('button');
  deleteButton.className = 'btn o';
  deleteButton.type = 'button';
  deleteButton.textContent = 'Eliminar';
  deleteButton.setAttribute(
    'aria-label',
    `Eliminar comentario de ${review.authorName}`,
  );
  deleteButton.addEventListener('click', () =>
    deleteApprovedReview(review.id, article),
  );

  metadata.append(author, date);
  actions.append(editButton, deleteButton);
  article.append(metadata, message, actions);
  return article;
}

function startApprovedReviewEdit(review, article) {
  const form = document.createElement('form');
  form.className = 'approved-review-edit';

  const authorLabel = document.createElement('label');
  authorLabel.textContent = 'Nombre';
  const authorInput = document.createElement('input');
  authorInput.type = 'text';
  authorInput.name = 'authorName';
  authorInput.maxLength = 80;
  authorInput.required = true;
  authorInput.value = review.authorName;
  authorLabel.appendChild(authorInput);

  const messageLabel = document.createElement('label');
  messageLabel.textContent = 'Comentario';
  const messageInput = document.createElement('textarea');
  messageInput.name = 'message';
  messageInput.maxLength = 2000;
  messageInput.required = true;
  messageInput.value = review.message;
  messageLabel.appendChild(messageInput);

  const actions = document.createElement('div');
  actions.className = 'pending-review-actions';
  const saveButton = document.createElement('button');
  saveButton.className = 'btn';
  saveButton.type = 'submit';
  saveButton.textContent = 'Guardar';

  const cancelButton = document.createElement('button');
  cancelButton.className = 'btn o';
  cancelButton.type = 'button';
  cancelButton.textContent = 'Cancelar';
  cancelButton.addEventListener('click', () => {
    article.replaceWith(createApprovedReview(review));
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    saveApprovedReview(review.id, {
      authorName: authorInput.value,
      message: messageInput.value,
    }, article);
  });

  actions.append(saveButton, cancelButton);
  form.append(authorLabel, messageLabel, actions);
  article.replaceChildren(form);
  authorInput.focus();
}

async function loadApprovedReviews(announceLoading = false) {
  if (approvedReviewLoadInProgress || approvedReviewMutationInProgress) {
    return false;
  }

  approvedReviewLoadInProgress = true;
  approvedReviewRefresh.disabled = true;
  const originalRefreshText = approvedReviewRefresh.textContent;
  approvedReviewRefresh.textContent = 'Actualizando...';
  approvedReviewList.querySelectorAll('button').forEach((button) => {
    button.disabled = true;
  });
  if (announceLoading) {
    approvedReviewStatus.textContent = 'Actualizando comentarios publicados...';
  }
  approvedReviewStatus.classList.remove('moderation-error');

  try {
    const response = await fetch('/api/admin/reviews?status=approved', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const result = await response.json();
    if (!response.ok || !Array.isArray(result.reviews)) {
      throw new Error(result.error || 'No se pudieron cargar los comentarios.');
    }

    approvedReviewList.replaceChildren(
      ...result.reviews.map(createApprovedReview),
    );
    approvedReviewStatus.textContent = result.reviews.length
      ? `${result.reviews.length} comentario(s) publicado(s) en inicio.`
      : 'No hay comentarios aprobados en inicio.';
    return true;
  } catch (error) {
    console.error('Could not load approved comments:', error);
    approvedReviewStatus.textContent =
      error.message || 'No se pudieron cargar los comentarios publicados.';
    approvedReviewStatus.classList.add('moderation-error');
    return false;
  } finally {
    approvedReviewLoadInProgress = false;
    approvedReviewRefresh.disabled = false;
    approvedReviewRefresh.textContent = originalRefreshText;
    approvedReviewList.querySelectorAll('button').forEach((button) => {
      button.disabled = false;
    });
  }
}

async function saveApprovedReview(id, content, article) {
  if (approvedReviewLoadInProgress || approvedReviewMutationInProgress) return;

  approvedReviewMutationInProgress = true;
  const buttons = article.querySelectorAll('button');
  buttons.forEach((button) => {
    button.disabled = true;
  });
  approvedReviewStatus.classList.remove('moderation-error');
  approvedReviewStatus.textContent = 'Guardando comentario...';

  let saved = false;
  try {
    const response = await fetch('/api/admin/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ id, action: 'edit', ...content }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || 'No se pudo editar el comentario.');
    }
    saved = true;
  } catch (error) {
    console.error('Could not edit approved comment:', error);
    approvedReviewStatus.textContent =
      error.message || 'No se pudo editar el comentario.';
    approvedReviewStatus.classList.add('moderation-error');
  } finally {
    approvedReviewMutationInProgress = false;
    buttons.forEach((button) => {
      button.disabled = false;
    });
  }

  if (saved && (await loadApprovedReviews())) {
    approvedReviewStatus.textContent = 'Comentario actualizado.';
  }
}

async function deleteApprovedReview(id, article) {
  if (approvedReviewLoadInProgress || approvedReviewMutationInProgress) return;
  if (!window.confirm('¿Eliminar este comentario aprobado? Esta acción no se puede deshacer.')) {
    return;
  }

  approvedReviewMutationInProgress = true;
  const buttons = article.querySelectorAll('button');
  buttons.forEach((button) => {
    button.disabled = true;
  });
  approvedReviewStatus.classList.remove('moderation-error');
  approvedReviewStatus.textContent = 'Eliminando comentario...';

  let deleted = false;
  try {
    const response = await fetch('/api/admin/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ id, action: 'delete' }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || 'No se pudo eliminar el comentario.');
    }
    deleted = true;
  } catch (error) {
    console.error('Could not delete approved comment:', error);
    approvedReviewStatus.textContent =
      error.message || 'No se pudo eliminar el comentario.';
    approvedReviewStatus.classList.add('moderation-error');
  } finally {
    approvedReviewMutationInProgress = false;
    buttons.forEach((button) => {
      button.disabled = false;
    });
  }

  if (deleted && (await loadApprovedReviews())) {
    approvedReviewStatus.textContent = 'Comentario eliminado.';
  }
}

async function loadPendingReviews(announceLoading = false) {
  if (pendingReviewLoadInProgress || reviewModerationInProgress) return;

  pendingReviewLoadInProgress = true;
  reviewQueueRefresh.disabled = true;
  const originalRefreshText = reviewQueueRefresh.textContent;
  reviewQueueRefresh.textContent = 'Actualizando...';
  reviewQueue.querySelectorAll('button').forEach((button) => {
    button.disabled = true;
  });
  if (announceLoading) {
    reviewQueueStatus.textContent = 'Actualizando comentarios...';
  }
  reviewQueueStatus.classList.remove('moderation-error');

  try {
    const response = await fetch('/api/admin/reviews?status=pending', {
      credentials: 'same-origin',
      cache: 'no-store',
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
  } finally {
    pendingReviewLoadInProgress = false;
    reviewQueueRefresh.disabled = false;
    reviewQueueRefresh.textContent = originalRefreshText;
    reviewQueue.querySelectorAll('button').forEach((button) => {
      button.disabled = false;
    });
  }
}

async function moderateReview(review, status, article) {
  if (pendingReviewLoadInProgress || reviewModerationInProgress) return;

  reviewModerationInProgress = true;
  const buttons = article.querySelectorAll('button');
  buttons.forEach((button) => {
    button.disabled = true;
  });
  reviewQueueStatus.classList.remove('moderation-error');

  let moderated = false;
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
    moderated = true;
  } catch (error) {
    console.error('Could not moderate comment:', error);
    reviewQueueStatus.textContent =
      error.message || 'No se pudo guardar la decisión.';
    reviewQueueStatus.classList.add('moderation-error');
    buttons.forEach((button) => {
      button.disabled = false;
    });
  } finally {
    reviewModerationInProgress = false;
  }

  if (moderated) {
    await loadPendingReviews();
    if (status === 'approved') {
      await loadApprovedReviews();
    }
  }
}

function renderContentFields(content) {
  originalSiteContent = {};
  impactStoryEditor = null;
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

      if (field.type === 'impact-stories') {
        impactStoryEditor = createImpactStoriesEditor(
          field,
          content[field.key] ?? field.value,
        );
        originalSiteContent[field.key] = impactStoryEditor.serialized.value;
        fieldGrid.appendChild(impactStoryEditor.element);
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
      if (
        (field.key === 'contact.applicationDescription' &&
          savedValue === LEGACY_APPLICATION_DESCRIPTION) ||
        (field.fallbackOnEmpty &&
          typeof savedValue === 'string' &&
          !savedValue.trim())
      ) {
        input.value = field.value;
      } else {
        input.value = savedValue ?? field.value;
      }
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
  siteContentStatus.classList.remove(
    'moderation-error',
    'save-success',
    'is-saving',
  );
  const submitButton = siteContentForm.querySelector('button[type="submit"]');
  const content = Object.fromEntries(
    Array.from(new FormData(siteContentForm).entries()).filter(
      ([key, value]) => value !== originalSiteContent[key],
    ),
  );
  if (Object.keys(content).length === 0) {
    siteContentStatus.textContent = 'No hay cambios para guardar.';
    return;
  }

  const originalButtonText = submitButton.textContent;
  submitButton.disabled = true;
  submitButton.textContent = 'Guardando...';
  siteContentForm.setAttribute('aria-busy', 'true');
  siteContentStatus.textContent = 'Guardando cambios...';
  siteContentStatus.classList.add('is-saving');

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
    let photoCleanupFailed = false;
    for (const slot of impactStoryEditor?.getRemovedPhotoSlots() || []) {
      try {
        const cleanupResponse = await fetch('/api/admin/photos/remove', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ slot }),
        });
        if (!cleanupResponse.ok) {
          photoCleanupFailed = true;
          console.error(`Could not remove photo for ${slot}.`);
        }
      } catch (error) {
        photoCleanupFailed = true;
        console.error(`Could not remove photo for ${slot}:`, error);
      }
    }
    siteContentStatus.textContent = photoCleanupFailed
      ? 'Historias guardadas, pero no se pudieron eliminar todas las fotos asociadas.'
      : 'Cambios guardados. Se mostrarán en las páginas al recargarlas.';
    siteContentStatus.classList.add('save-success');
    if (photoCleanupFailed) {
      siteContentStatus.classList.add('moderation-error');
      siteContentStatus.classList.remove('save-success');
    }
  } catch (error) {
    console.error('Could not save editable site content:', error);
    siteContentStatus.textContent =
      error.message || 'No se pudieron guardar los cambios.';
    siteContentStatus.classList.add('moderation-error');
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = originalButtonText;
    siteContentForm.setAttribute('aria-busy', 'false');
    siteContentStatus.classList.remove('is-saving');
  }
});

reviewQueueRefresh.addEventListener('click', () =>
  loadPendingReviews(true),
);
approvedReviewRefresh.addEventListener('click', () =>
  loadApprovedReviews(true),
);

document.getElementById('logoutButton').addEventListener('click', async function () {
  await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' });
  window.location.replace('/Admin-Login/Admin-Login.html');
});

verifySession().then((authenticated) => {
  if (authenticated) {
    loadPendingReviews();
    loadApprovedReviews();
    loadSiteContent();
    window.setInterval(() => {
      if (!document.hidden) {
        loadPendingReviews();
        loadApprovedReviews();
      }
    }, 30000);
  }
});
