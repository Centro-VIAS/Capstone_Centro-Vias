const IMPACT_STORY_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const storyList = document.getElementById('additional-impact-stories');
const storyAdmin = document.querySelector('[data-impact-story-admin]');
const addStoryButton = document.getElementById('add-impact-story');
const storyForm = document.getElementById('impact-story-form');
const storyStatus = document.getElementById('impact-story-status');
const tutorialToggle = document.getElementById('donation-tutorial-toggle');
const tutorialPanel = document.getElementById('donation-tutorial-panel');
const tutorialVideo = tutorialPanel?.querySelector('video');
const closeTutorialButton = document.getElementById('close-donation-tutorial');
const wishlistItems = document.getElementById('wishlist-items');
let impactStories = [];
let editingStoryId = null;
let adminSession = false;
let savingStory = false;

function getAllowedUrl(value, isImage = false) {
  if (typeof value !== 'string' || !value) return null;

  try {
    const url = new URL(value);
    const isAmazonHost =
      url.hostname === 'amazon.com' || url.hostname.endsWith('.amazon.com');
    const isAmazonImageHost =
      url.hostname.endsWith('.media-amazon.com') ||
      url.hostname.endsWith('.ssl-images-amazon.com');
    if (
      url.protocol !== 'https:' ||
      (isImage ? !isAmazonImageHost : !isAmazonHost)
    ) {
      return null;
    }
    return url.href;
  } catch (_error) {
    return null;
  }
}

function createWishlistProduct(product) {
  if (
    !product ||
    typeof product.name !== 'string' ||
    !product.name.trim()
  ) {
    return null;
  }

  const amazonUrl = getAllowedUrl(product.amazonUrl);
  if (!amazonUrl) return null;

  const article = document.createElement('article');
  article.className = 'wishlist-product';

  const link = document.createElement('a');
  link.className = 'wishlist-product-link';
  link.href = amazonUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('aria-label', `Comprar ${product.name} en Amazon`);

  const imageUrl = getAllowedUrl(product.imageUrl, true);
  if (imageUrl) {
    const image = document.createElement('img');
    image.src = imageUrl;
    image.alt = product.name;
    image.loading = 'lazy';
    image.decoding = 'async';
    link.appendChild(image);
  } else {
    const imagePlaceholder = document.createElement('div');
    imagePlaceholder.className = 'wishlist-product-image-placeholder';
    imagePlaceholder.setAttribute('role', 'img');
    imagePlaceholder.setAttribute('aria-label', product.name);
    link.appendChild(imagePlaceholder);
  }

  article.appendChild(link);
  return article;
}

async function initializeWishlist() {
  if (!wishlistItems) return;

  try {
    const response = await fetch('/api/wishlist', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    let result;
    try {
      result = await response.json();
    } catch (_error) {
      throw new Error('La respuesta de la lista de deseos no es válida.');
    }
    if (!response.ok) {
      throw new Error(result?.error || 'No se pudo cargar la lista de deseos.');
    }
    if (!result || !Array.isArray(result.products)) {
      throw new Error('La respuesta de la lista de deseos no contiene artículos.');
    }

    const cards = result.products
      .slice(0, 4)
      .map(createWishlistProduct)
      .filter(Boolean);
    if (cards.length) {
      wishlistItems.replaceChildren(...cards);
    } else {
      const emptyState = document.createElement('p');
      emptyState.className = 'wishlist-status';
      emptyState.textContent = 'No hay artículos disponibles en este momento.';
      wishlistItems.replaceChildren(emptyState);
    }
  } catch (error) {
    console.error('Could not load synchronized Amazon wishlist:', error);
    const errorState = document.createElement('p');
    errorState.className = 'wishlist-status';
    errorState.textContent = 'No se pudo cargar la lista de deseos ahora.';
    wishlistItems.replaceChildren(errorState);
  }
}

if (tutorialToggle && tutorialPanel && tutorialVideo && closeTutorialButton) {
  tutorialToggle.addEventListener('click', () => {
    tutorialPanel.hidden = false;
    tutorialPanel.classList.add('is-opening');
    tutorialToggle.setAttribute('aria-expanded', 'true');
    tutorialVideo.focus();
  });

  closeTutorialButton.addEventListener('click', () => {
    tutorialVideo.pause();
    tutorialPanel.classList.remove('is-opening');
    tutorialPanel.hidden = true;
    tutorialToggle.setAttribute('aria-expanded', 'false');
    tutorialToggle.focus();
  });
}

function getImpactStories(value) {
  if (typeof value !== 'string' || !value.trim()) return [];

  let stories;
  try {
    stories = JSON.parse(value);
  } catch (error) {
    console.error('Could not parse saved impact stories:', error);
    return [];
  }

  if (!Array.isArray(stories)) return [];
  return stories.filter(
    (story) =>
      story &&
      typeof story.id === 'string' &&
      IMPACT_STORY_ID_PATTERN.test(story.id) &&
      typeof story.quote === 'string' &&
      story.quote.trim() &&
      typeof story.author === 'string' &&
      story.author.trim(),
  );
}

function createImpactStory(story) {
  const article = document.createElement('article');
  article.className = 'impact-story impact-story-extra';

  const photo = document.createElement('div');
  photo.className = 'ph impact-photo';
  photo.dataset.photoSlot = `donations-story-${story.id}`;
  photo.dataset.imageAlt = `Foto de la historia de impacto de ${story.author}`;
  photo.textContent = '[ foto ]';

  const quote = document.createElement('p');
  quote.className = 'impact-quote';
  quote.append(document.createTextNode(`“${story.quote.trim()}”`));

  const author = document.createElement('b');
  author.style.fontStyle = 'normal';
  author.style.color = 'var(--gd)';
  author.textContent = `— ${story.author.trim()}`;
  quote.appendChild(author);

  article.append(photo, quote);
  if (adminSession) {
    const actions = document.createElement('div');
    actions.className = 'impact-story-actions';

    const editButton = document.createElement('button');
    editButton.className = 'btn o';
    editButton.type = 'button';
    editButton.textContent = 'Editar historia';
    editButton.addEventListener('click', () => openStoryForm(story));

    const deleteButton = document.createElement('button');
    deleteButton.className = 'btn o';
    deleteButton.type = 'button';
    deleteButton.textContent = 'Eliminar historia';
    deleteButton.addEventListener('click', () => deleteImpactStory(story.id));

    actions.append(editButton, deleteButton);
    article.appendChild(actions);
  }
  return article;
}

function renderImpactStories() {
  if (!storyList) return;
  storyList.replaceChildren(...impactStories.map(createImpactStory));
}

function openStoryForm(story = null) {
  editingStoryId = story?.id || null;
  storyForm.elements.quote.value = story?.quote || '';
  storyForm.elements.author.value = story?.author || '';
  storyForm.elements.photo.value = '';
  storyStatus.textContent = '';
  storyForm.hidden = false;
  addStoryButton.hidden = true;
  storyForm.elements.quote.focus();
}

function closeStoryForm() {
  storyForm.reset();
  storyForm.hidden = true;
  addStoryButton.hidden = false;
  editingStoryId = null;
  storyStatus.textContent = '';
}

async function readApiResponse(response, fallbackMessage) {
  let result;
  try {
    result = await response.json();
  } catch (_error) {
    throw new Error(fallbackMessage);
  }
  if (!response.ok) {
    throw new Error(result.error || fallbackMessage);
  }
  return result;
}

async function saveImpactStories(stories) {
  const response = await fetch('/api/admin/site-content', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({
      content: { 'donations.impactStories': JSON.stringify(stories) },
    }),
  });
  return readApiResponse(response, 'No se pudo guardar la historia.');
}

async function uploadImpactStoryPhoto(story, file) {
  const formData = new FormData();
  formData.set('slot', `donations-story-${story.id}`);
  formData.set('file', file);
  formData.set('alt', `Foto de la historia de impacto de ${story.author}`);

  const response = await fetch('/api/admin/photos/upload', {
    method: 'POST',
    credentials: 'same-origin',
    body: formData,
  });
  return readApiResponse(response, 'No se pudo subir la foto.');
}

async function deleteImpactStory(id) {
  if (!window.confirm('¿Eliminar esta historia de impacto?')) return;
  const remainingStories = impactStories.filter((story) => story.id !== id);
  try {
    await saveImpactStories(remainingStories);
    impactStories = remainingStories;
    renderImpactStories();

    const response = await fetch('/api/admin/photos/remove', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ slot: `donations-story-${id}` }),
    });
    await readApiResponse(response, 'No se pudo eliminar la foto asociada.');
    storyStatus.textContent = 'Historia eliminada.';
  } catch (error) {
    console.error('Could not delete impact story:', error);
    storyStatus.textContent =
      error.message || 'No se pudo eliminar la historia.';
  }
}

async function initializeImpactStories() {
  if (!storyList) return;

  const contentPromise = window.siteContentReady || Promise.resolve({});
  const sessionPromise = fetch('/api/session', {
    credentials: 'same-origin',
    cache: 'no-store',
  })
    .then((response) => response.ok)
    .catch((error) => {
      console.error('Could not check the administrator session:', error);
      return false;
    });
  const [content, isAdmin] = await Promise.all([contentPromise, sessionPromise]);
  impactStories = getImpactStories(content['donations.impactStories']);
  adminSession = isAdmin;
  renderImpactStories();

  if (!adminSession || !storyAdmin || !storyForm || !storyStatus) return;
  storyAdmin.hidden = false;
  addStoryButton.addEventListener('click', () => openStoryForm());
  document
    .getElementById('cancel-impact-story')
    .addEventListener('click', closeStoryForm);

  storyForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (savingStory) return;

    const quote = storyForm.elements.quote.value.trim();
    const author = storyForm.elements.author.value.trim();
    const photo = storyForm.elements.photo.files[0];
    const story = {
      id: editingStoryId || crypto.randomUUID(),
      quote,
      author,
    };
    const nextStories = editingStoryId
      ? impactStories.map((existing) =>
          existing.id === editingStoryId ? story : existing,
        )
      : [...impactStories, story];
    let storySaved = false;
    savingStory = true;
    storyForm.querySelector('[type="submit"]').disabled = true;
    storyStatus.textContent = 'Guardando historia...';

    try {
      await saveImpactStories(nextStories);
      storySaved = true;
      impactStories = nextStories;
      editingStoryId = story.id;
      renderImpactStories();
      if (photo) await uploadImpactStoryPhoto(story, photo);
      window.location.reload();
    } catch (error) {
      console.error('Could not save impact story:', error);
      storyStatus.textContent = storySaved
        ? `Historia guardada, pero hubo un error al procesar la foto: ${error.message}`
        : error.message || 'No se pudo guardar la historia.';
    } finally {
      savingStory = false;
      storyForm.querySelector('[type="submit"]').disabled = false;
    }
  });
}

window.donationsStoriesReady = initializeImpactStories();
window.donationsWishlistReady = initializeWishlist();
