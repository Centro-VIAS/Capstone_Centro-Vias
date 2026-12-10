async function loadPublicPhotos() {
  let manifest = {};
  try {
    const response = await fetch('/api/photos', { cache: 'no-store' });
    if (response.ok) manifest = await response.json();
  } catch (error) {
    console.error('Could not load public photos:', error);
  }

  document.querySelectorAll('[data-photo-slot]').forEach((slot) => {
    if (!slot.dataset.placeholderHtml) {
      slot.dataset.placeholderHtml = slot.innerHTML;
    }

    const entry = manifest[slot.dataset.photoSlot];
    if (!entry?.path) return;

    slot.replaceChildren();
    const image = document.createElement('img');
    image.src = entry.path.startsWith('Images/photos/')
      ? `/api/photo?path=${encodeURIComponent(entry.path)}`
      : `/${entry.path}`;
    image.alt = entry.alt || '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.width = 1280;
    image.height = 1024;
    image.style.width = '100%';
    image.style.height = '100%';
    image.style.objectFit =
      slot.dataset.photoSlot === 'donations-feature' ? 'contain' : 'cover';
    slot.classList.add('has-photo');
    slot.appendChild(image);
  });

  return manifest;
}

function getActivityPhotoUrl(path) {
  return path.startsWith('Images/photos/')
    ? `/api/photo?path=${encodeURIComponent(path)}`
    : `/${path}`;
}

function getActivityPhotos(entry) {
  const photos = Array.isArray(entry)
    ? entry
    : entry?.path
      ? [{ ...entry, id: 'legacy' }]
      : [];
  return photos
    .filter((photo) => photo && typeof photo.path === 'string')
    .map((photo, index) => ({
      id: typeof photo.id === 'string' ? photo.id : `legacy-${index}`,
      path: photo.path,
      alt: typeof photo.alt === 'string' ? photo.alt : '',
    }));
}

function renderActivityGallery(gallery) {
  const state = activityGalleryStates.get(gallery);
  const content = gallery.querySelector('.activity-gallery-content');
  const navigation = gallery.querySelector('.activity-gallery-navigation');
  const previousButton = gallery.querySelector('.gallery-previous');
  const nextButton = gallery.querySelector('.gallery-next');
  const position = gallery.querySelector('.gallery-position');
  if (!state || !content || !navigation || !previousButton || !nextButton || !position) return;

  if (state.photos.length === 0) {
    content.innerHTML = state.placeholder;
  } else {
    const photo = state.photos[state.index];
    const image = document.createElement('img');
    image.src = getActivityPhotoUrl(photo.path);
    image.alt = photo.alt;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.width = 1280;
    image.height = 1024;
    content.replaceChildren(image);
  }

  navigation.hidden = false;
  previousButton.disabled = state.photos.length < 2;
  nextButton.disabled = state.photos.length < 2;
  position.textContent = state.photos.length
    ? `${state.index + 1} de ${state.photos.length}`
    : 'Sin fotos';
  if (state.photos.length > 1) {
    gallery.tabIndex = 0;
  } else {
    gallery.removeAttribute('tabindex');
  }

  const adminPanel = document.querySelector(
    `[data-activity-photo-admin="${gallery.dataset.activityGallery}"]`,
  );
  const removeButton = adminPanel?.querySelector('[data-gallery-remove]');
  if (removeButton) removeButton.hidden = state.photos.length === 0;
}

const activityGalleryStates = new WeakMap();

function setupActivityGalleries(manifest) {
  document.querySelectorAll('[data-activity-gallery]').forEach((gallery) => {
    const content = gallery.querySelector('.activity-gallery-content');
    const previousButton = gallery.querySelector('.gallery-previous');
    const nextButton = gallery.querySelector('.gallery-next');
    if (!content || !previousButton || !nextButton) return;

    const state = {
      photos: getActivityPhotos(manifest[gallery.dataset.activityGallery]),
      index: 0,
      placeholder: content.innerHTML,
    };
    activityGalleryStates.set(gallery, state);

    previousButton.addEventListener('click', () => {
      state.index = (state.index - 1 + state.photos.length) % state.photos.length;
      renderActivityGallery(gallery);
    });
    nextButton.addEventListener('click', () => {
      state.index = (state.index + 1) % state.photos.length;
      renderActivityGallery(gallery);
    });
    gallery.addEventListener('keydown', (event) => {
      if (state.photos.length < 2) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        previousButton.click();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        nextButton.click();
      }
    });

    renderActivityGallery(gallery);
  });
}

function setupActivityGalleryEditors() {
  document.querySelectorAll('[data-activity-photo-admin]').forEach((panel) => {
    const slot = panel.dataset.activityPhotoAdmin;
    const gallery = [...document.querySelectorAll('[data-activity-gallery]')].find(
      (candidate) => candidate.dataset.activityGallery === slot,
    );
    const fileInput = panel.querySelector('[data-gallery-file]');
    const altInput = panel.querySelector('[data-gallery-alt]');
    const uploadButton = panel.querySelector('[data-gallery-upload]');
    const removeButton = panel.querySelector('[data-gallery-remove]');
    const status = panel.querySelector('[data-gallery-status]');
    const state = gallery && activityGalleryStates.get(gallery);
    if (!gallery || !fileInput || !altInput || !uploadButton || !removeButton || !status || !state) {
      return;
    }

    panel.hidden = false;
    uploadButton.addEventListener('click', async () => {
      if (!fileInput.reportValidity() || !altInput.reportValidity()) return;

      uploadButton.disabled = true;
      removeButton.disabled = true;
      status.textContent = 'Guardando foto...';

      const formData = new FormData();
      formData.set('slot', slot);
      formData.set('file', fileInput.files[0]);
      formData.set('alt', altInput.value.trim());

      try {
        const response = await fetch('/api/admin/photos/upload', {
          method: 'POST',
          credentials: 'same-origin',
          body: formData,
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          status.textContent = result.error || 'No se pudo guardar la foto.';
          return;
        }
        if (typeof result.id !== 'string' || typeof result.path !== 'string') {
          status.textContent = 'El servidor no devolvió los datos de la foto.';
          return;
        }

        state.photos.push({
          id: result.id,
          path: result.path,
          alt: altInput.value.trim(),
        });
        state.index = state.photos.length - 1;
        renderActivityGallery(gallery);
        fileInput.value = '';
        altInput.value = '';
        status.textContent = 'Foto guardada.';
      } catch (_error) {
        status.textContent = 'Error de conexión al guardar la foto.';
      } finally {
        uploadButton.disabled = false;
        removeButton.disabled = false;
      }
    });

    removeButton.addEventListener('click', async () => {
      const photo = state.photos[state.index];
      if (!photo) return;

      uploadButton.disabled = true;
      removeButton.disabled = true;
      status.textContent = 'Eliminando foto...';
      try {
        const response = await fetch('/api/admin/photos/remove', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slot, photoId: photo.id }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          status.textContent = result.error || 'No se pudo eliminar la foto.';
          return;
        }

        state.photos.splice(state.index, 1);
        state.index = Math.min(state.index, state.photos.length - 1);
        renderActivityGallery(gallery);
        status.textContent = 'Foto eliminada.';
      } catch (_error) {
        status.textContent = 'Error de conexión al eliminar la foto.';
      } finally {
        uploadButton.disabled = false;
        removeButton.disabled = false;
      }
    });
  });
}

function injectInlineEditorStyles() {
  if (document.getElementById('inline-photo-editor-styles')) return;

  const style = document.createElement('style');
  style.id = 'inline-photo-editor-styles';
  style.textContent = `
    [data-photo-slot] { position: relative; }
    .inline-photo-editor {
      position: absolute;
      right: 10px;
      bottom: 10px;
      z-index: 20;
      display: flex;
      align-items: center;
      gap: 8px;
      max-width: calc(100% - 20px);
      padding: 8px;
      border: 1px solid #ccd7c7;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.96);
      box-shadow: 0 4px 14px rgba(31, 42, 29, 0.14);
    }
    .inline-photo-editor button {
      min-height: 36px;
      padding: 7px 10px;
      border: 1px solid #2f6b2a;
      border-radius: 8px;
      background: #2f6b2a;
      color: #fff;
      font: 700 13px "Segoe UI", Arial, sans-serif;
      cursor: pointer;
    }
    .inline-photo-editor button.remove {
      border-color: #9a3412;
      background: #fff;
      color: #9a3412;
    }
    .inline-photo-editor button:disabled {
      cursor: wait;
      opacity: 0.65;
    }
    .inline-photo-status {
      max-width: 180px;
      color: #55624f;
      font: 600 12px "Segoe UI", Arial, sans-serif;
    }
  `;
  document.head.appendChild(style);
}

function restorePlaceholder(slot) {
  if (slot.dataset.placeholderHtml) {
    slot.innerHTML = slot.dataset.placeholderHtml;
  }
}

async function uploadInlinePhoto(slot, file) {
  const status = slot.querySelector('.inline-photo-status');
  const addButton = slot.querySelector('.inline-add-photo');
  const removeButton = slot.querySelector('.inline-remove-photo');
  if (status) status.textContent = 'Guardando...';
  if (addButton) addButton.disabled = true;
  if (removeButton) removeButton.disabled = true;

  const formData = new FormData();
  formData.set('slot', slot.dataset.photoSlot);
  formData.set('file', file);
  formData.set('alt', slot.dataset.imageAlt || '');

  try {
    const response = await fetch('/api/admin/photos/upload', {
      method: 'POST',
      credentials: 'same-origin',
      body: formData,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (status) status.textContent = result.error || 'No se pudo guardar.';
      return;
    }

    const preview = URL.createObjectURL(file);
    slot.querySelectorAll('img').forEach((image) => image.remove());
    const image = document.createElement('img');
    image.src = preview;
    image.alt = slot.dataset.imageAlt || '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.width = 1280;
    image.height = 1024;
    image.style.width = '100%';
    image.style.height = '100%';
    image.style.objectFit =
      slot.dataset.photoSlot === 'donations-feature' ? 'contain' : 'cover';
    slot.appendChild(image);
    slot.classList.add('has-photo');
    if (status) status.textContent = 'Guardada';
    const removeButton = slot.querySelector('.inline-remove-photo');
    if (removeButton) removeButton.hidden = false;
    addButton.textContent = 'Reemplazar';
  } catch (_error) {
    if (status) status.textContent = 'Error de conexión';
  } finally {
    if (addButton) addButton.disabled = false;
    if (removeButton) removeButton.disabled = false;
  }
}

async function removeInlinePhoto(slot) {
  const status = slot.querySelector('.inline-photo-status');
  if (status) status.textContent = 'Eliminando...';

  try {
    const response = await fetch('/api/admin/photos/remove', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot: slot.dataset.photoSlot }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (status) status.textContent = result.error || 'No se pudo eliminar.';
      return;
    }

    slot.querySelectorAll('img').forEach((image) => image.remove());
    slot.classList.remove('has-photo');
    restorePlaceholder(slot);
    document.querySelectorAll('.inline-photo-editor').forEach((editor) => editor.remove());
    setupInlineEditors({});
  } catch (_error) {
    if (status) status.textContent = 'Error de conexión';
  }
}

function setupInlinePhotoEditor(slot, manifest = {}) {
  if (slot.querySelector('.inline-photo-editor')) return;

  injectInlineEditorStyles();
  slot.style.position = 'relative';
  const editor = document.createElement('div');
  editor.className = 'inline-photo-editor';

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/jpeg,image/png,image/webp,image/gif';
  fileInput.hidden = true;

  const addButton = document.createElement('button');
  addButton.type = 'button';
  addButton.className = 'inline-add-photo';
  addButton.textContent = manifest[slot.dataset.photoSlot]?.path ? 'Reemplazar' : 'Añadir';

  const removeButton = document.createElement('button');
  removeButton.type = 'button';
  removeButton.className = 'inline-remove-photo remove';
  removeButton.textContent = 'Eliminar';
  removeButton.hidden = !manifest[slot.dataset.photoSlot]?.path;

  const status = document.createElement('span');
  status.className = 'inline-photo-status';
  status.setAttribute('role', 'status');

  addButton.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) uploadInlinePhoto(slot, file);
  });
  removeButton.addEventListener('click', () => removeInlinePhoto(slot));

  editor.append(fileInput, addButton, removeButton, status);
  slot.appendChild(editor);
}

function setupInlineEditors(manifest) {
  document.querySelectorAll('[data-photo-slot]').forEach((slot) => {
    setupInlinePhotoEditor(slot, manifest);
  });
}

window.setupInlinePhotoEditor = (slot) => {
  if (slot instanceof HTMLElement) setupInlinePhotoEditor(slot);
};

function setupAdminNavigation() {
  if (document.querySelector('[data-admin-navigation-link]')) return;

  const navigation = document.querySelector('header nav');
  if (!navigation) return;

  const adminLink = document.createElement('a');
  adminLink.href = '/Admin-Login/dashboard.html';
  adminLink.textContent = 'Administración';
  adminLink.dataset.adminNavigationLink = 'true';
  navigation.appendChild(adminLink);
}

async function initializePhotoManager() {
  await (window.activityListReady || Promise.resolve());
  await (window.donationsStoriesReady || Promise.resolve());
  const manifest = await loadPublicPhotos();
  setupActivityGalleries(manifest);

  try {
    const session = await fetch('/api/session', { credentials: 'same-origin' });
    if (session.ok) {
      setupAdminNavigation();
      setupInlineEditors(manifest);
      setupActivityGalleryEditors();
    }
  } catch (_error) {
    // Public visitors keep the normal photo experience.
  }
}

initializePhotoManager();
