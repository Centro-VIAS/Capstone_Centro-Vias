const ACTIVITY_CONTENT_PREFIX = 'activities.item.';
const ACTIVITY_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidSavedActivity(activity, id) {
  return (
    activity &&
    typeof activity === 'object' &&
    !Array.isArray(activity) &&
    activity.id === id &&
    ACTIVITY_ID_PATTERN.test(id) &&
    typeof activity.label === 'string' &&
    activity.label.trim().length > 0 &&
    activity.label.trim().length <= 80 &&
    typeof activity.title === 'string' &&
    activity.title.trim().length > 0 &&
    activity.title.trim().length <= 100 &&
    typeof activity.description === 'string' &&
    activity.description.trim().length > 0 &&
    activity.description.trim().length <= 1000 &&
    typeof activity.details === 'string' &&
    activity.details.length <= 2000
  );
}

function readSavedActivities(content) {
  return Object.entries(content)
    .filter(([key]) => key.startsWith(ACTIVITY_CONTENT_PREFIX))
    .map(([key, value]) => {
      const id = key.slice(ACTIVITY_CONTENT_PREFIX.length);
      try {
        const activity = JSON.parse(value);
        if (isValidSavedActivity(activity, id)) return activity;
      } catch (error) {
        console.error(`Could not parse saved activity ${id}:`, error);
        return null;
      }

      console.error(`Saved activity ${id} has an invalid format.`);
      return null;
    })
    .filter(Boolean)
    .sort((left, right) => left.title.localeCompare(right.title, 'es'));
}

function createAdminPhotoPanel(slot) {
  const panel = document.createElement('div');
  panel.className = 'activity-photo-admin';
  panel.dataset.activityPhotoAdmin = slot;
  panel.hidden = true;

  const altLabel = document.createElement('label');
  altLabel.append('Texto alternativo de la foto');
  const altInput = document.createElement('input');
  altInput.type = 'text';
  altInput.dataset.galleryAlt = 'true';
  altInput.maxLength = 250;
  altInput.required = true;
  altInput.placeholder = 'Describe brevemente la foto';
  altLabel.appendChild(altInput);

  const fileLabel = document.createElement('label');
  fileLabel.append('Selecciona una foto');
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.dataset.galleryFile = 'true';
  fileInput.accept = 'image/jpeg,image/png,image/webp,image/gif';
  fileInput.required = true;
  fileLabel.appendChild(fileInput);

  const actions = document.createElement('div');
  actions.className = 'activity-photo-admin-actions';

  const uploadButton = document.createElement('button');
  uploadButton.type = 'button';
  uploadButton.className = 'button button-green';
  uploadButton.dataset.galleryUpload = 'true';
  uploadButton.textContent = 'Subir foto';

  const removeButton = document.createElement('button');
  removeButton.type = 'button';
  removeButton.className = 'button gallery-remove';
  removeButton.dataset.galleryRemove = 'true';
  removeButton.textContent = 'Eliminar foto actual';
  removeButton.hidden = true;

  const status = document.createElement('p');
  status.className = 'gallery-admin-status';
  status.dataset.galleryStatus = 'true';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  actions.append(uploadButton, removeButton);
  panel.append(altLabel, fileLabel, actions, status);
  return panel;
}

function getActivityField(story, key, content) {
  const savedValue = content[key];
  if (typeof savedValue === 'string') return savedValue;
  return story.querySelector(`[data-site-content="${key}"]`)?.textContent.trim() || '';
}

function createActivityManagement(story, activity, content, builtIn = false) {
  const controls = document.createElement('div');
  controls.className = 'activity-management';
  controls.dataset.activityManagement = '';
  controls.hidden = true;

  const actions = document.createElement('div');
  actions.className = 'activity-management-actions';

  const editButton = document.createElement('button');
  editButton.type = 'button';
  editButton.className = 'button button-green';
  editButton.textContent = 'Editar actividad';

  const deleteButton = document.createElement('button');
  deleteButton.type = 'button';
  deleteButton.className = 'button activity-delete';
  deleteButton.textContent = 'Eliminar actividad';
  actions.append(editButton, deleteButton);

  const form = document.createElement('form');
  form.className = 'activity-edit-form';
  form.hidden = true;

  const fields = [
    { name: 'title', label: 'Nombre de la actividad', maxLength: 100, required: true },
    { name: 'label', label: 'Frase corta', maxLength: 80, required: false },
    { name: 'description', label: 'Descripción', maxLength: 1000, required: true, multiline: true },
    { name: 'details', label: 'Detalles', maxLength: 2000, required: false, multiline: true },
  ];
  const inputs = new Map();
  for (const field of fields) {
    const label = document.createElement('label');
    label.textContent = field.label;
    const input = document.createElement(field.multiline ? 'textarea' : 'input');
    if (!field.multiline) input.type = 'text';
    input.name = field.name;
    input.maxLength = field.maxLength;
    input.required = field.required;
    label.appendChild(input);
    form.appendChild(label);
    inputs.set(field.name, input);
  }

  const formActions = document.createElement('div');
  formActions.className = 'activity-management-actions';
  const saveButton = document.createElement('button');
  saveButton.type = 'submit';
  saveButton.className = 'button button-green';
  saveButton.textContent = 'Guardar cambios';
  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = 'button activity-cancel';
  cancelButton.textContent = 'Cancelar';
  formActions.append(saveButton, cancelButton);

  const status = document.createElement('p');
  status.className = 'activity-management-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  form.appendChild(formActions);
  controls.append(actions, form, status);
  story.querySelector('.story-copy')?.appendChild(controls);

  const currentActivity = builtIn
    ? {
        id: activity.id,
        label: getActivityField(story, `activities.${activity.id}Label`, content),
        title: getActivityField(story, `activities.${activity.id}Title`, content),
        description: getActivityField(story, `activities.${activity.id}Description`, content),
        details: getActivityField(story, `activities.${activity.id}Details`, content),
      }
    : activity;

  editButton.addEventListener('click', () => {
    for (const [name, input] of inputs) input.value = currentActivity[name] || '';
    form.hidden = false;
    inputs.get('title')?.focus();
  });
  cancelButton.addEventListener('click', () => {
    form.hidden = true;
    status.textContent = '';
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const updatedActivity = Object.fromEntries(
      [...inputs].map(([name, input]) => [name, input.value.trim()]),
    );
    updatedActivity.id = activity.id;
    if (!updatedActivity.label) updatedActivity.label = 'Actividad';

    const entries = builtIn
      ? Object.fromEntries(
          Object.entries(updatedActivity)
            .filter(([name]) => name !== 'id')
            .map(([name, value]) => [`activities.${activity.id}${name[0].toUpperCase()}${name.slice(1)}`, value]),
        )
      : {
          [`${ACTIVITY_CONTENT_PREFIX}${activity.id}`]: JSON.stringify(updatedActivity),
        };
    await saveActivityContent(entries, saveButton, status, 'Actividad actualizada.');
  });

  deleteButton.addEventListener('click', async () => {
    if (!window.confirm(`¿Eliminar la actividad «${currentActivity.title}»?`)) return;
    const entries = builtIn
      ? { [`activities.deleted.${activity.id}`]: 'true' }
      : {
          [`${ACTIVITY_CONTENT_PREFIX}${activity.id}`]: JSON.stringify({
            ...activity,
            deleted: true,
          }),
        };
    await saveActivityContent(entries, deleteButton, status, 'Actividad eliminada.');
  });
}

async function saveActivityContent(content, button, status, successMessage) {
  button.disabled = true;
  status.textContent = 'Guardando...';
  try {
    const response = await fetch('/api/admin/site-content', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    });
    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error('El servidor devolvió una respuesta no válida.');
    }
    if (!response.ok || result.ok !== true) {
      throw new Error(result.error || 'No se pudo guardar la actividad.');
    }

    status.textContent = successMessage;
    window.setTimeout(() => window.location.reload(), 500);
    return true;
  } catch (error) {
    console.error('Could not save activity changes:', error);
    status.textContent = error.message || 'No se pudo guardar la actividad.';
    return false;
  } finally {
    button.disabled = false;
  }
}

function createActivityGallery(activity, index) {
  const slot = `activity-${activity.id}`;
  const story = document.createElement('article');
  story.className = index % 2 === 1 ? 'activity-story reverse' : 'activity-story';

  const gallery = document.createElement('div');
  gallery.className = 'story-photo activity-gallery';
  gallery.dataset.activityGallery = slot;
  gallery.setAttribute('role', 'group');
  gallery.setAttribute('aria-label', `Galería de fotos: ${activity.title}`);

  const content = document.createElement('div');
  content.className = 'activity-gallery-content';
  content.setAttribute('aria-live', 'polite');
  const placeholder = document.createElement('span');
  placeholder.textContent = `Aún no hay fotos de ${activity.title}`;
  content.appendChild(placeholder);

  const navigation = document.createElement('div');
  navigation.className = 'activity-gallery-navigation';
  navigation.hidden = true;

  const previous = document.createElement('button');
  previous.type = 'button';
  previous.className = 'gallery-previous';
  previous.setAttribute('aria-label', 'Foto anterior');
  previous.textContent = '←';

  const position = document.createElement('span');
  position.className = 'gallery-position';
  position.setAttribute('aria-live', 'polite');

  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'gallery-next';
  next.setAttribute('aria-label', 'Foto siguiente');
  next.textContent = '→';

  navigation.append(previous, position, next);
  gallery.append(content, navigation);

  const copy = document.createElement('div');
  copy.className = 'story-copy';

  const label = document.createElement('p');
  label.className = 'card-label';
  label.textContent = activity.label;

  const title = document.createElement('h3');
  title.textContent = activity.title;

  const description = document.createElement('p');
  description.textContent = activity.description;
  copy.append(label, title, description);

  if (activity.details) {
    const details = document.createElement('p');
    details.className = 'story-details';
    const heading = document.createElement('strong');
    heading.textContent = 'Detalles de la actividad: ';
    const text = document.createElement('span');
    text.textContent = activity.details;
    details.append(heading, text);
    copy.appendChild(details);
  }

  copy.appendChild(createAdminPhotoPanel(slot));
  story.append(gallery, copy);
  createActivityManagement(story, activity, {}, false);
  return story;
}

function renderSavedActivities(content) {
  const storyList = document.querySelector('.story-list');
  if (!storyList) return;

  document.querySelectorAll('.activity-story[data-activity-id]').forEach((story) => {
    const id = story.dataset.activityId;
    if (content[`activities.deleted.${id}`] === 'true') {
      story.hidden = true;
      document.querySelector(`[data-activity-summary-id="${id}"]`)?.setAttribute('hidden', '');
      return;
    }

    createActivityManagement(story, { id }, content, true);
  });

  readSavedActivities(content).forEach((activity, index) => {
    if (activity.deleted === true) return;
    storyList.appendChild(createActivityGallery(activity, index));
  });
}

async function setupActivityCreator() {
  const panel = document.querySelector('[data-admin-activity-panel]');
  const form = panel?.querySelector('[data-activity-create-form]');
  const status = panel?.querySelector('[data-activity-create-status]');
  const submitButton = form?.querySelector('button[type="submit"]');
  if (!panel || !form || !status || !submitButton) return;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const fields = new FormData(form);
    const activity = {
      id: crypto.randomUUID(),
      label: String(fields.get('label') || '').trim() || 'Actividad',
      title: String(fields.get('title') || '').trim(),
      description: String(fields.get('description') || '').trim(),
      details: String(fields.get('details') || '').trim(),
    };

    submitButton.disabled = true;
    status.textContent = 'Guardando actividad...';
    try {
      const saved = await saveActivityContent(
        { [`${ACTIVITY_CONTENT_PREFIX}${activity.id}`]: JSON.stringify(activity) },
        submitButton,
        status,
        'Actividad guardada. Actualizando la página...',
      );
      if (saved) form.reset();
    } catch (error) {
      console.error('Could not save activity:', error);
      status.textContent = error.message || 'No se pudo guardar la actividad.';
    } finally {
      submitButton.disabled = false;
    }
  });

  try {
    const response = await fetch('/api/session', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (response.status === 401) return;
    if (!response.ok) {
      throw new Error(`Session API returned ${response.status}`);
    }
    const session = await response.json();
    if (session.authenticated === true) {
      panel.hidden = false;
      document.querySelectorAll('[data-activity-management]').forEach((controls) => {
        controls.hidden = false;
      });
    }
  } catch (error) {
    console.error('Could not check administrator access for activities:', error);
  }
}

const savedActivitiesReady = Promise.resolve(window.siteContentReady || {})
  .then((content) => {
    renderSavedActivities(content);
  })
  .catch((error) => {
    console.error('Could not render saved activities:', error);
  });

window.activityListReady = savedActivitiesReady;
setupActivityCreator();
