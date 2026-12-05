// Scripts de la página Contacto y Admisiones.
const MAX_APPLICATION_OPTIONS = 20;

const applicationFormCard = document.getElementById('application-form-card');
const applicationOptionsOpen = document.getElementById(
  'application-options-open',
);
const applicationOptionsDialog = document.getElementById(
  'application-options-dialog',
);
const applicationOptionsClose = document.getElementById(
  'application-options-close',
);
const applicationOptionsList = document.getElementById(
  'application-options-list',
);

function isValidApplicationUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch (_error) {
    return false;
  }
}

async function loadApplicationOptions() {
  try {
    const content = await window.siteContentReady;
    const savedOptions = JSON.parse(content?.['contact.applicationOptions'] || '[]');
    if (!Array.isArray(savedOptions)) return;

    const options = savedOptions.filter(
      (option) =>
        option &&
        typeof option.label === 'string' &&
        option.label.trim().length > 0 &&
        option.label.trim().length <= 120 &&
        typeof option.url === 'string' &&
        option.url.length <= 1000 &&
        isValidApplicationUrl(option.url),
    ).slice(0, MAX_APPLICATION_OPTIONS);
    if (options.length === 0) return;

    options.forEach((option) => {
      const link = document.createElement('a');
      link.className = 'btn application-option-link';
      link.href = option.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = option.label.trim();
      applicationOptionsList.appendChild(link);
    });

    applicationFormCard.hidden = false;
    applicationOptionsOpen.addEventListener('click', () =>
      applicationOptionsDialog.showModal(),
    );
    applicationOptionsClose.addEventListener('click', () =>
      applicationOptionsDialog.close(),
    );
    applicationOptionsDialog.addEventListener('click', (event) => {
      if (event.target === applicationOptionsDialog) {
        applicationOptionsDialog.close();
      }
    });
  } catch (error) {
    console.error('Could not load application form options:', error);
  }
}

loadApplicationOptions();
