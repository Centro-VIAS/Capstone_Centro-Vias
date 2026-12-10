const IMPACT_STORY_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  return article;
}

window.donationsStoriesReady = window.siteContentReady.then((content) => {
  const storyList = document.getElementById('additional-impact-stories');
  if (!storyList) return;

  const stories = getImpactStories(content['donations.impactStories']);
  storyList.replaceChildren(...stories.map(createImpactStory));
});
