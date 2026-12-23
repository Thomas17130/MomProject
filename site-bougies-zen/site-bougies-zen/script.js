const toggle = document.querySelector('.menu-toggle');
const nav = document.querySelector('.nav');

toggle.addEventListener('click', () => {
  const isOpen = nav.classList.toggle('open');
  toggle.setAttribute('aria-expanded', String(isOpen));
  toggle.setAttribute('aria-label', isOpen ? 'Fermer le menu' : 'Ouvrir le menu');
  if (!isOpen) closePracticeMenu();
});

const practiceDropdown = document.querySelector('.nav-dropdown');
const practiceDropdownButton = practiceDropdown?.querySelector('.nav-dropdown-toggle');
const practiceMenu = practiceDropdown?.querySelector('.nav-dropdown-menu');

function closePracticeMenu() {
  if (!practiceDropdown || !practiceDropdownButton || !practiceMenu) return;
  practiceDropdown.classList.remove('is-open');
  practiceDropdownButton.setAttribute('aria-expanded', 'false');
  practiceMenu.hidden = true;
}

practiceDropdownButton?.addEventListener('click', () => {
  const isOpen = practiceDropdownButton.getAttribute('aria-expanded') !== 'true';
  practiceDropdown.classList.toggle('is-open', isOpen);
  practiceDropdownButton.setAttribute('aria-expanded', String(isOpen));
  practiceMenu.hidden = !isOpen;
});

document.addEventListener('click', event => {
  if (practiceDropdown && !practiceDropdown.contains(event.target)) closePracticeMenu();
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && practiceDropdownButton?.getAttribute('aria-expanded') === 'true') {
    closePracticeMenu();
    practiceDropdownButton.focus();
  }
});

document.querySelectorAll('.nav a').forEach(link => link.addEventListener('click', () => {
  nav.classList.remove('open');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-label', 'Ouvrir le menu');
  closePracticeMenu();
}));

const observer = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
      observer.unobserve(entry.target);
    }
  });
}, { threshold: 0.12 });
document.querySelectorAll('.reveal').forEach(element => observer.observe(element));

const carousel = document.querySelector('.carousel-viewport');
if (carousel) {
  const track = carousel.querySelector('.carousel-track');
  fetch('/api/carousel')
    .then(response => {
      if (!response.ok) throw new Error('Les photos du carrousel sont momentanément indisponibles.');
      return response.json();
    })
    .then(items => {
      track.replaceChildren(...items.map((item, index) => {
        const card = document.createElement('article');
        card.className = `creation${index === 0 ? ' is-active' : ''}`;
        card.setAttribute('aria-hidden', String(index !== 0));
        const photo = document.createElement('div');
        photo.className = 'creation-photo';
        const link = document.createElement('a');
        link.href = 'catalogue.html';
        link.setAttribute('aria-label', 'Découvrir le catalogue des créations');
        const image = document.createElement('img');
        image.src = item.image;
        image.alt = item.alt;
        image.loading = 'lazy';
        const label = document.createElement('span');
        label.className = 'creation-label';
        label.textContent = item.label;
        link.append(image, label);
        photo.append(link);

        const info = document.createElement('div');
        info.className = 'creation-info';
        const caption = document.createElement('div');
        const tag = document.createElement('p');
        tag.className = 'tag';
        tag.textContent = item.tag;
        const title = document.createElement('h3');
        title.textContent = item.title;
        caption.append(tag, title);
        const controls = document.createElement('div');
        controls.className = 'carousel-controls';
        controls.setAttribute('aria-label', 'Commandes du carrousel');
        [-1, 1].forEach(direction => {
          const button = document.createElement('button');
          button.className = 'carousel-control';
          button.type = 'button';
          button.dataset.carouselDirection = String(direction);
          button.setAttribute('aria-label', direction < 0 ? 'Photo précédente' : 'Photo suivante');
          button.textContent = direction < 0 ? '←' : '→';
          controls.append(button);
        });
        info.append(caption, controls);
        card.append(photo, info);
        return card;
      }));

      const cards = [...track.querySelectorAll('.creation')];
      if (!cards.length) {
        const message = document.createElement('p');
        message.className = 'empty-state';
        message.textContent = 'Les nouveautés seront bientôt disponibles.';
        track.append(message);
        return;
      }

      let activeIndex = 0;
      const autoplayEnabled = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let autoplayTimer;
      function showCard(index) {
        activeIndex = (index + cards.length) % cards.length;
        cards.forEach((card, cardIndex) => {
          const isActive = cardIndex === activeIndex;
          card.classList.toggle('is-active', isActive);
          card.setAttribute('aria-hidden', String(!isActive));
        });
      }
      function startAutoplay() {
        window.clearInterval(autoplayTimer);
        if (autoplayEnabled && cards.length > 1) {
          autoplayTimer = window.setInterval(() => showCard(activeIndex + 1), 5000);
        }
      }
      track.querySelectorAll('.carousel-control').forEach(control => control.addEventListener('click', () => {
        showCard(activeIndex + Number(control.dataset.carouselDirection));
        startAutoplay();
      }));
      showCard(activeIndex);
      startAutoplay();
    })
    .catch(error => {
      const message = document.createElement('p');
      message.className = 'empty-state';
      message.textContent = error.message;
      track.replaceChildren(message);
    });
}

const eventSection = document.getElementById('evenements');
if (eventSection) {
  fetch('/api/events')
    .then(response => {
      if (!response.ok) throw new Error('Les événements sont momentanément indisponibles.');
      return response.json();
    })
    .then(events => {
      const eventList = document.createElement('div');
      eventList.className = 'events-list';
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayString = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const upcomingEvents = events.filter(event => event.date >= todayString).sort((a, b) => a.date.localeCompare(b.date));
      if (!upcomingEvents.length) {
        const empty = document.createElement('article');
        empty.className = 'event-item';
        const title = document.createElement('h3');
        title.textContent = 'Aucun événement prévu pour le moment';
        const message = document.createElement('p');
        message.textContent = 'Les prochaines dates seront annoncées ici.';
        empty.append(title, message);
        eventList.append(empty);
      } else {
        upcomingEvents.forEach(event => {
          const item = document.createElement('article');
          item.className = 'event-item';
          const date = document.createElement('p');
          date.className = 'event-date';
          date.textContent = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date(`${event.date}T00:00:00`));
          const title = document.createElement('h3');
          title.textContent = event.title;
          const location = document.createElement('p');
          location.className = 'event-location';
          location.textContent = event.location;
          const description = document.createElement('p');
          description.textContent = event.description;
          item.append(date, title, location, description);
          eventList.append(item);
        });
      }
      eventSection.querySelector('.event-item')?.remove();
      eventSection.append(eventList);
    })
    .catch(error => {
      const message = document.createElement('p');
      message.className = 'form-message';
      message.textContent = error.message;
      eventSection.append(message);
    });
}

const contactForm = document.getElementById('contactForm');
if (contactForm) contactForm.addEventListener('submit', async event => {
  event.preventDefault();
  const submitButton = contactForm.querySelector('button[type="submit"]');
  const status = document.getElementById('formMessage');
  const formData = new FormData(contactForm);
  const values = Object.fromEntries(formData);
  values.receiveCopy = formData.has('receiveCopy');
  submitButton.disabled = true;
  status.textContent = 'Envoi de votre message…';

  try {
    const response = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values)
    });
    if (response.status === 405) {
      throw new Error('Le serveur d’envoi du site est indisponible. Lancez le site avec « npm start » plutôt qu’avec Live Server.');
    }
    const responseText = await response.text();
    let result = {};
    if (responseText) {
      try {
        result = JSON.parse(responseText);
      } catch {
        throw new Error(`Le serveur du formulaire a renvoyé une réponse invalide (HTTP ${response.status}). Vérifiez que le site est lancé avec son serveur Node.js.`);
      }
    }
    if (!response.ok) {
      throw new Error(result.error || `Le serveur du formulaire a répondu avec une erreur (HTTP ${response.status}).`);
    }
    if (!result.sent || !result.message) {
      throw new Error('Le serveur du formulaire n’a pas confirmé l’envoi. Vérifiez sa configuration e-mail.');
    }
    status.textContent = result.message;
    contactForm.reset();
  } catch (error) {
    status.textContent = error instanceof TypeError
      ? 'Impossible de joindre le serveur d’envoi. Vérifiez que le site est lancé avec « npm start ».'
      : error.message || 'Une erreur est survenue. Réessayez plus tard.';
  } finally {
    submitButton.disabled = false;
  }
});
