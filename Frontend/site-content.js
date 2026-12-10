function isSafeContentUrl(value) {
  try {
    const url = new URL(value, window.location.origin);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol);
  } catch (_error) {
    return false;
  }
}

function isSafeMediaUrl(value) {
  try {
    const url = new URL(value, window.location.origin);
    return ['http:', 'https:'].includes(url.protocol);
  } catch (_error) {
    return false;
  }
}

async function applySiteContent() {
  try {
    const response = await fetch('/api/site-content', { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`Content API returned ${response.status}`);
    }
    const result = await response.json();
    const content = { ...(result.content || {}) };
    if (
      content['contact.applicationDescription'] ===
      'Una oración sobre lo que pide el formulario, para que las familias sepan qué preparar.'
    ) {
      content['contact.applicationDescription'] = '';
    }

    document.querySelectorAll('[data-site-content]').forEach((element) => {
      const value = content[element.dataset.siteContent];
      if (typeof value === 'string') element.textContent = value;
    });

    document
      .querySelectorAll('[data-site-content-href]')
      .forEach((element) => {
        const value = content[element.dataset.siteContentHref];
        if (typeof value === 'string' && value.trim() && isSafeContentUrl(value)) {
          element.hidden = false;
          element.setAttribute('href', value);
          if (element.dataset.siteContentHref.startsWith('contact.')) {
            element.target = '_blank';
            element.rel = 'noopener noreferrer';
          }
        } else if (typeof value === 'string' && !value.trim()) {
          const fallbackHref = element.dataset.siteContentFallbackHref;
          if (fallbackHref && isSafeContentUrl(fallbackHref)) {
            element.hidden = false;
            element.setAttribute('href', fallbackHref);
          } else {
            element.removeAttribute('href');
            if (element.hasAttribute('data-site-content-hide-empty')) {
              element.hidden = true;
            }
          }
        }
      });

    document.querySelectorAll('[data-site-content-email]').forEach((element) => {
      const value = content[element.dataset.siteContentEmail];
      if (typeof value === 'string' && value.includes('@')) {
        element.setAttribute('href', `mailto:${value}`);
      } else if (typeof value === 'string') {
        element.removeAttribute('href');
      }
    });

    document.querySelectorAll('[data-site-content-phone]').forEach((element) => {
      const value = content[element.dataset.siteContentPhone];
      if (typeof value === 'string') {
        const number = value.replace(/[^\d+]/g, '');
        if (/^\+?\d{7,15}$/.test(number)) {
          element.setAttribute('href', `tel:${number}`);
        } else {
          element.removeAttribute('href');
        }
      }
    });

    document.querySelectorAll('[data-site-content-src]').forEach((element) => {
      const value = content[element.dataset.siteContentSrc];
      if (typeof value === 'string' && value.trim() && isSafeMediaUrl(value)) {
        element.setAttribute('src', value);
      }
    });

    document.querySelectorAll('[data-site-content-map]').forEach((element) => {
      const address = content['shared.address'];
      if (typeof address === 'string' && address.trim()) {
        const embedUrl = new URL('https://maps.google.com/maps');
        embedUrl.searchParams.set('q', address.trim());
        embedUrl.searchParams.set('output', 'embed');
        element.setAttribute('src', embedUrl.toString());
      }
    });

    return content;
  } catch (error) {
    console.error('Could not apply saved site content:', error);
    return {};
  }
}

window.siteContentReady = applySiteContent();
