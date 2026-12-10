const IMPACT_STORY_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const storyList = document.getElementById('additional-impact-stories');
const storyAdminControls = document.getElementById('impact-story-admin-controls');
let impactStories = [];
let isAdmin = false;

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
  article.dataset.storyId = story.id;

  const photo = document.createElement('div');
  photo.className = 'ph impact-photo';
  photo.dataset.photoSlot = `donations-story-${story.id}`;
  photo.dataset.imageAlt = `Foto de la historia de impacto de ${story.author}`;
  photo.textContent = '[ foto ]';

  const quote = document.createElement('p');
  quote.className = 'impact-quote';
  quote.dataset.impactQuote = 'true';
  quote.append(document.createTextNode(`“${story.quote.trim()}”`));

  const author = document.createElement('b');
  author.dataset.impactAuthor = 'true';
  author.style.fontStyle = 'normal';
  author.style.color = 'var(--gd)';
  author.textContent = `— ${story.author.trim()}`;
  quote.appendChild(author);

  article.append(photo, quote);
  if (isAdmin) {
    const actions = document.createElement('div');
    actions.className = 'impact-story-actions';

    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'btn o';
    editButton.textContent = 'Editar';
    editButton.addEventListener('click', () => {
      const currentStory = impactStories.find((item) => item.id === story.id);
      if (currentStory) openStoryForm(currentStory);
    });

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'btn o';
    removeButton.textContent = 'Eliminar';
    removeButton.addEventListener('click', () =>
      removeImpactStory(story, article),
    );

    actions.append(editButton, removeButton);
    article.appendChild(actions);
  }
  return article;
}

function renderImpactStories() {
  storyList.replaceChildren(...impactStories.map(createImpactStory));
}

function setStoryStatus(message) {
  const status = storyAdminControls.querySelector('[data-impact-story-status]');
  if (status) status.textContent = message;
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
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.error || 'No se pudieron guardar las historias.');
  }
}

function openStoryForm(story = null) {
  storyAdminControls.querySelector('.impact-story-form')?.remove();
  const addButton = storyAdminControls.querySelector('.impact-story-add');
  addButton.hidden = true;

  const form = document.createElement('form');
  form.className = 'impact-story-form';

  const quoteLabel = document.createElement('label');
  quoteLabel.textContent = 'Cita';
  const quoteInput = document.createElement('textarea');
  quoteInput.maxLength = 2000;
  quoteInput.required = true;
  quoteInput.value = story?.quote || '';
  quoteLabel.appendChild(quoteInput);

  const authorLabel = document.createElement('label');
  authorLabel.textContent = 'Autor';
  const authorInput = document.createElement('input');
  authorInput.type = 'text';
  authorInput.maxLength = 200;
  authorInput.required = true;
  authorInput.value = story?.author || '';
  authorLabel.appendChild(authorInput);

  const actions = document.createElement('div');
  actions.className = 'impact-story-form-actions';
  const saveButton = document.createElement('button');
  saveButton.type = 'submit';
  saveButton.className = 'btn';
  saveButton.textContent = 'Guardar historia';

  const cancelButton = document.createElement('button');
  cancelButton.type = 'button';
  cancelButton.className = 'btn o';
  cancelButton.textContent = 'Cancelar';
  cancelButton.addEventListener('click', () => {
    form.remove();
    addButton.hidden = false;
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    saveButton.disabled = true;
    setStoryStatus('Guardando historia...');
    const updatedStory = {
      id: story?.id || crypto.randomUUID(),
      quote: quoteInput.value.trim(),
      author: authorInput.value.trim(),
    };
    const updatedStories = story
      ? impactStories.map((item) =>
          item.id === story.id ? updatedStory : item,
        )
      : [...impactStories, updatedStory];

    try {
      await saveImpactStories(updatedStories);
      impactStories = updatedStories;

      if (story) {
        const article = storyList.querySelector(
          `[data-story-id="${story.id}"]`,
        );
        if (article) {
          article.querySelector('[data-impact-quote]').firstChild.textContent =
            `“${updatedStory.quote}”`;
          article.querySelector('[data-impact-author]').textContent =
            `— ${updatedStory.author}`;
          const photo = article.querySelector('[data-image-alt]');
          photo.dataset.imageAlt =
            `Foto de la historia de impacto de ${updatedStory.author}`;
          const image = photo.querySelector('img');
          if (image) image.alt = photo.dataset.imageAlt;
        }
      } else {
        const article = createImpactStory(updatedStory);
        storyList.appendChild(article);
        const photo = article.querySelector('[data-photo-slot]');
        window.setupInlinePhotoEditor?.(photo);
      }

      form.remove();
      addButton.hidden = false;
      setStoryStatus('Historia guardada. Añade su foto en este espacio.');
    } catch (error) {
      console.error('Could not save an impact story:', error);
      setStoryStatus(error.message || 'No se pudo guardar la historia.');
      saveButton.disabled = false;
    }
  });

  actions.append(saveButton, cancelButton);
  form.append(quoteLabel, authorLabel, actions);
  storyAdminControls.appendChild(form);
  quoteInput.focus();
}

async function removeImpactStory(story, article) {
  if (!window.confirm('¿Eliminar esta historia de impacto?')) return;

  const updatedStories = impactStories.filter((item) => item.id !== story.id);
  const actionButtons = article.querySelectorAll('button');
  actionButtons.forEach((button) => {
    button.disabled = true;
  });
  setStoryStatus('Eliminando historia...');

  try {
    await saveImpactStories(updatedStories);
    impactStories = updatedStories;
    article.remove();

    const response = await fetch('/api/admin/photos/remove', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ slot: `donations-story-${story.id}` }),
    });
    if (!response.ok) {
      throw new Error('La historia se eliminó, pero no se pudo borrar su foto.');
    }
    setStoryStatus('Historia eliminada.');
  } catch (error) {
    console.error('Could not remove an impact story:', error);
    setStoryStatus(error.message || 'No se pudo eliminar la historia.');
  } finally {
    actionButtons.forEach((button) => {
      button.disabled = false;
    });
  }
}

async function initializeImpactStories(content) {
  impactStories = getImpactStories(content['donations.impactStories']);
  try {
    const response = await fetch('/api/session', { credentials: 'same-origin' });
    isAdmin = response.ok;
  } catch (error) {
    console.error('Could not check the session for story controls:', error);
    isAdmin = false;
  }

  renderImpactStories();
  if (isAdmin) {
    const addButton = document.createElement('button');
    addButton.type = 'button';
    addButton.className = 'btn impact-story-add';
    addButton.setAttribute('aria-label', 'Añadir otra historia');
    addButton.innerHTML =
      '<span class="impact-story-plus" aria-hidden="true">+</span><span>Añadir otra historia</span>';
    addButton.addEventListener('click', () => openStoryForm());

    const status = document.createElement('p');
    status.dataset.impactStoryStatus = 'true';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    storyAdminControls.append(addButton, status);
  }
}

window.donationsStoriesReady = window.siteContentReady.then((content) => {
  if (!storyList || !storyAdminControls) return;
  return initializeImpactStories(content);
});
