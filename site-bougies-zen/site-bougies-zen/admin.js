const loginPanel = document.getElementById('loginPanel');
const workspace = document.getElementById('adminWorkspace');
const loginForm = document.getElementById('loginForm');
const loginMessage = document.getElementById('loginMessage');
const logoutButton = document.getElementById('logoutButton');
const productForm = document.getElementById('productForm');
const productNameInput = document.getElementById('productName');
const productRefInput = document.getElementById('productRef');
const productList = document.getElementById('adminProductList');
const formMessage = document.getElementById('productFormMessage');
const listMessage = document.getElementById('adminListMessage');
const countLabel = document.getElementById('adminProductCount');
const productImagesInput = document.getElementById('productImagesInput');
const productImagePreviews = document.getElementById('productImagePreviews');
const eventForm = document.getElementById('eventForm');
const eventList = document.getElementById('adminEventList');
const eventMessage = document.getElementById('eventFormMessage');
const carouselForm = document.getElementById('carouselForm');
const carouselList = document.getElementById('adminCarouselList');
const carouselMessage = document.getElementById('carouselFormMessage');
const categoryNames = {
  cadres: 'Cadres',
  composition: 'Composition',
  noel: 'Noël',
  'plaisir-offrir': "Plaisir d'offrir",
  'portes-cles': 'Portes clés',
  serenite: 'Sérénité',
  tendresse: 'Tendresse'
};

let selectedProductImages = [];
let selectedCarouselImage = null;
let currentCarouselImage = '';
let products = [];
let productsLoaded = false;
let currentProductNumber = null;
let currentReferenceSuffix = 'couleur';
let referenceManuallyEdited = false;

async function apiRequest(url, options = {}) {
  const headers = { ...options.headers };
  if (!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, { ...options, headers });
  if (response.status === 204) return null;
  const responseText = await response.text();
  let result;
  try {
    result = responseText ? JSON.parse(responseText) : {};
  } catch {
    throw new Error(
      response.headers.get('content-type')?.includes('text/html')
        ? 'Le serveur a renvoyé une page HTML au lieu de l’API. Redémarrez le site avec « npm start » depuis le dossier du projet.'
        : `Réponse invalide du serveur (HTTP ${response.status}).`
    );
  }
  if (!response.ok) throw new Error(result.error || 'Une erreur est survenue.');
  return result;
}

async function uploadImages(files) {
  const body = new FormData();
  files.forEach(file => body.append('images', file));
  const result = await apiRequest('/api/admin/images', { method: 'POST', body });
  return result.images;
}

function setAuthenticated(authenticated) {
  loginPanel.hidden = authenticated;
  workspace.hidden = !authenticated;
  document.getElementById('eventsWorkspace').hidden = !authenticated;
  document.getElementById('carouselWorkspace').hidden = !authenticated;
  logoutButton.hidden = !authenticated;
  if (authenticated) loadAdminData();
}

function clearProductImages() {
  selectedProductImages.forEach(image => {
    if (image.previewUrl) URL.revokeObjectURL(image.previewUrl);
  });
  selectedProductImages = [];
  productImagesInput.value = '';
  renderProductImagePreviews();
}

function renderProductImagePreviews() {
  productImagePreviews.replaceChildren(...selectedProductImages.map((item, index) => {
    const preview = document.createElement('div');
    preview.className = 'admin-image-preview';
    const image = document.createElement('img');
    image.src = item.previewUrl || item.src;
    image.alt = `Photo ${index + 1} du produit`;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'text-button danger-button';
    remove.textContent = 'Retirer';
    remove.setAttribute('aria-label', `Retirer la photo ${index + 1}`);
    remove.addEventListener('click', () => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      selectedProductImages.splice(index, 1);
      renderProductImagePreviews();
    });
    preview.append(image, remove);
    return preview;
  }));
}

function getReferenceParts(reference) {
  const match = /^MC\.(.+)\.(\d+)\.(.+)$/.exec(reference);
  if (!match) return null;
  const number = Number(match[2]);
  return Number.isSafeInteger(number) && number > 0
    ? { number, suffix: match[3] }
    : null;
}

function formatReferencePart(value) {
  return value.trim().replace(/[.\s]+/g, '-').replace(/^-+|-+$/g, '');
}

function getNextProductNumber() {
  const highestNumber = products.reduce((highest, product) => {
    const parts = getReferenceParts(product.ref);
    return parts ? Math.max(highest, parts.number) : highest;
  }, 0);
  return highestNumber + 1;
}

function updateGeneratedProductReference() {
  if (referenceManuallyEdited) return;

  const name = formatReferencePart(productNameInput.value) || 'nom_du_produit';
  const number = currentProductNumber || getNextProductNumber();
  const suffix = formatReferencePart(currentReferenceSuffix) || 'couleur';
  productRefInput.value = `MC.${name}.${number}.${suffix}`;
}

function resetProductForm() {
  productForm.reset();
  document.getElementById('productId').value = '';
  currentProductNumber = null;
  currentReferenceSuffix = 'couleur';
  referenceManuallyEdited = false;
  updateGeneratedProductReference();
  document.getElementById('productFormTitle').textContent = 'Nouvelle création';
  document.getElementById('saveProductButton').textContent = 'Ajouter le produit';
  document.getElementById('cancelEditButton').hidden = true;
  formMessage.textContent = '';
  clearProductImages();
}

function beginEdit(product) {
  const referenceParts = getReferenceParts(product.ref);
  document.getElementById('productId').value = product.id;
  productNameInput.value = product.name;
  productRefInput.value = product.ref;
  currentProductNumber = referenceParts?.number || null;
  currentReferenceSuffix = referenceParts?.suffix || 'couleur';
  referenceManuallyEdited = false;
  document.getElementById('productCategory').value = product.category;
  document.getElementById('productPrice').value = product.price;
  document.getElementById('productDescription').value = product.description;
  clearProductImages();
  selectedProductImages = (product.images || [product.image]).map(src => ({ src }));
  renderProductImagePreviews();
  document.getElementById('productFormTitle').textContent = 'Modifier la création';
  document.getElementById('saveProductButton').textContent = 'Enregistrer les changements';
  document.getElementById('cancelEditButton').hidden = false;
  document.getElementById('productName').focus();
}

function createActionButton(label, className, handler) {
  const button = document.createElement('button');
  button.className = className;
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', handler);
  return button;
}

function renderProducts(products) {
  countLabel.textContent = `${products.length} produit${products.length > 1 ? 's' : ''}`;
  productList.replaceChildren(...products.map(product => {
    const row = document.createElement('article');
    row.className = 'admin-product-row';
    const image = document.createElement('img');
    image.src = (product.images || [product.image])[0];
    image.alt = '';
    image.loading = 'lazy';
    const details = document.createElement('div');
    details.className = 'admin-product-info';
    const name = document.createElement('h3');
    name.textContent = product.name;
    const metadata = document.createElement('p');
    const imageCount = (product.images || [product.image]).length;
    metadata.textContent = `${product.ref} · ${categoryNames[product.category] || product.category} · ${new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(product.price)} · ${imageCount} photo${imageCount > 1 ? 's' : ''}`;
    details.append(name, metadata);
    const actions = document.createElement('div');
    actions.className = 'admin-product-actions';
    actions.append(
      createActionButton('Modifier', 'text-button', () => beginEdit(product)),
      createActionButton('Supprimer', 'text-button danger-button', async () => {
        if (!window.confirm(`Supprimer « ${product.name} » ?`)) return;
        try {
          await apiRequest(`/api/admin/products/${encodeURIComponent(product.id)}`, { method: 'DELETE' });
          await loadProducts();
          if (document.getElementById('productId').value === product.id) resetProductForm();
        } catch (error) {
          listMessage.textContent = error.message;
        }
      })
    );
    row.append(image, details, actions);
    return row;
  }));
}

async function loadProducts() {
  listMessage.textContent = '';
  try {
    products = await apiRequest('/api/products');
    productsLoaded = true;
    renderProducts(products);
    updateGeneratedProductReference();
    return true;
  } catch (error) {
    listMessage.textContent = error.message;
    return false;
  }
}

function resetEventForm() {
  eventForm.reset();
  document.getElementById('eventId').value = '';
  document.getElementById('eventFormTitle').textContent = 'Nouvel événement';
  document.getElementById('saveEventButton').textContent = "Ajouter l'événement";
  document.getElementById('cancelEventEdit').hidden = true;
  eventMessage.textContent = '';
}

function beginEventEdit(event) {
  document.getElementById('eventId').value = event.id;
  document.getElementById('eventTitle').value = event.title;
  document.getElementById('eventDate').value = event.date;
  document.getElementById('eventLocation').value = event.location;
  document.getElementById('eventDescription').value = event.description;
  document.getElementById('eventFormTitle').textContent = 'Modifier l’événement';
  document.getElementById('saveEventButton').textContent = 'Enregistrer les changements';
  document.getElementById('cancelEventEdit').hidden = false;
  document.getElementById('eventTitle').focus();
}

function renderEvents(events) {
  const sortedEvents = [...events].sort((a, b) => a.date.localeCompare(b.date));
  eventList.replaceChildren(...sortedEvents.map(event => {
    const row = document.createElement('article');
    row.className = 'admin-manager-row';
    const details = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = event.title;
    const description = document.createElement('p');
    const date = new Date(`${event.date}T00:00:00`);
    description.textContent = `${new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(date)} · ${event.location}`;
    const summary = document.createElement('p');
    summary.textContent = event.description;
    details.append(title, description, summary);
    const actions = document.createElement('div');
    actions.className = 'admin-product-actions';
    actions.append(
      createActionButton('Modifier', 'text-button', () => beginEventEdit(event)),
      createActionButton('Supprimer', 'text-button danger-button', async () => {
        if (!window.confirm(`Supprimer « ${event.title} » ?`)) return;
        try {
          await apiRequest(`/api/admin/events/${encodeURIComponent(event.id)}`, { method: 'DELETE' });
          await loadEvents();
        } catch (error) {
          eventMessage.textContent = error.message;
        }
      })
    );
    row.append(details, actions);
    return row;
  }));
  if (!sortedEvents.length) {
    const empty = document.createElement('p');
    empty.className = 'form-message';
    empty.textContent = 'Aucun événement enregistré.';
    eventList.append(empty);
  }
}

async function loadEvents() {
  eventMessage.textContent = '';
  try {
    renderEvents(await apiRequest('/api/events'));
  } catch (error) {
    eventMessage.textContent = error.message;
  }
}

function resetCarouselForm() {
  if (selectedCarouselImage?.previewUrl) URL.revokeObjectURL(selectedCarouselImage.previewUrl);
  selectedCarouselImage = null;
  currentCarouselImage = '';
  carouselForm.reset();
  document.getElementById('carouselId').value = '';
  document.getElementById('carouselFormTitle').textContent = 'Ajouter une photo';
  document.getElementById('saveCarouselButton').textContent = 'Ajouter au carrousel';
  document.getElementById('cancelCarouselEdit').hidden = true;
  document.getElementById('carouselImagePreview').replaceChildren();
  carouselMessage.textContent = '';
}

function showCarouselImage(src, alt = 'Aperçu de la photo du carrousel') {
  const image = document.createElement('img');
  image.src = src;
  image.alt = alt;
  image.className = 'admin-carousel-preview';
  document.getElementById('carouselImagePreview').replaceChildren(image);
}

function beginCarouselEdit(item) {
  document.getElementById('carouselId').value = item.id;
  document.getElementById('carouselTitle').value = item.title;
  document.getElementById('carouselLabel').value = item.label;
  document.getElementById('carouselTag').value = item.tag;
  document.getElementById('carouselAlt').value = item.alt;
  currentCarouselImage = item.image;
  showCarouselImage(item.image, item.alt);
  document.getElementById('carouselFormTitle').textContent = 'Modifier la photo';
  document.getElementById('saveCarouselButton').textContent = 'Enregistrer les changements';
  document.getElementById('cancelCarouselEdit').hidden = false;
  document.getElementById('carouselTitle').focus();
}

function renderCarousel(items) {
  carouselList.replaceChildren(...items.map(item => {
    const row = document.createElement('article');
    row.className = 'admin-manager-row admin-carousel-row';
    const image = document.createElement('img');
    image.src = item.image;
    image.alt = '';
    image.loading = 'lazy';
    const details = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = item.title;
    const description = document.createElement('p');
    description.textContent = item.tag;
    details.append(title, description);
    const actions = document.createElement('div');
    actions.className = 'admin-product-actions';
    actions.append(
      createActionButton('Modifier', 'text-button', () => beginCarouselEdit(item)),
      createActionButton('Supprimer', 'text-button danger-button', async () => {
        if (!window.confirm(`Retirer « ${item.title} » du carrousel ?`)) return;
        try {
          await apiRequest(`/api/admin/carousel/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
          await loadCarousel();
        } catch (error) {
          carouselMessage.textContent = error.message;
        }
      })
    );
    row.append(image, details, actions);
    return row;
  }));
  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'form-message';
    empty.textContent = 'Aucune photo dans le carrousel.';
    carouselList.append(empty);
  }
}

async function loadCarousel() {
  carouselMessage.textContent = '';
  try {
    renderCarousel(await apiRequest('/api/carousel'));
  } catch (error) {
    carouselMessage.textContent = error.message;
  }
}

async function loadAdminData() {
  await Promise.all([loadProducts(), loadEvents(), loadCarousel()]);
}

loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  loginMessage.textContent = '';
  try {
    await apiRequest('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password: new FormData(loginForm).get('password') })
    });
    loginForm.reset();
    setAuthenticated(true);
  } catch (error) {
    loginMessage.textContent = error.message;
  }
});

logoutButton.addEventListener('click', async () => {
  try {
    await apiRequest('/api/admin/logout', { method: 'POST', body: '{}' });
    setAuthenticated(false);
  } catch (error) {
    listMessage.textContent = error.message;
  }
});

document.getElementById('chooseProductImages').addEventListener('click', () => productImagesInput.click());
productNameInput.addEventListener('input', updateGeneratedProductReference);
productRefInput.addEventListener('input', () => {
  referenceManuallyEdited = true;
});
productImagesInput.addEventListener('change', () => {
  const addedImages = [...productImagesInput.files];
  if (selectedProductImages.length + addedImages.length > 10) {
    formMessage.textContent = 'Un produit peut contenir au maximum 10 photos.';
    productImagesInput.value = '';
    return;
  }
  selectedProductImages.push(...addedImages.map(file => ({
    file,
    previewUrl: URL.createObjectURL(file)
  })));
  formMessage.textContent = '';
  renderProductImagePreviews();
  productImagesInput.value = '';
});

productForm.addEventListener('submit', async event => {
  event.preventDefault();
  formMessage.textContent = '';
  const productId = document.getElementById('productId').value;
  const editing = Boolean(productId);
  if (!editing && !productsLoaded && !(await loadProducts())) {
    formMessage.textContent = 'Impossible de charger les produits pour attribuer une référence.';
    return;
  }
  updateGeneratedProductReference();
  if (!productRefInput.value.trim()) {
    formMessage.textContent = 'La référence ne peut pas être vide.';
    return;
  }
  const data = Object.fromEntries(new FormData(productForm));
  data.price = Number(data.price);
  if (!selectedProductImages.length) {
    formMessage.textContent = 'Ajoutez au moins une photo au produit.';
    return;
  }
  try {
    const newFiles = selectedProductImages.filter(image => image.file).map(image => image.file);
    const uploadedImages = newFiles.length ? await uploadImages(newFiles) : [];
    let uploadedIndex = 0;
    data.images = selectedProductImages.map(image => image.file ? uploadedImages[uploadedIndex++] : image.src);
    await apiRequest(editing ? `/api/admin/products/${encodeURIComponent(productId)}` : '/api/admin/products', {
      method: editing ? 'PUT' : 'POST',
      body: JSON.stringify(data)
    });
    resetProductForm();
    formMessage.textContent = editing ? 'Les changements ont été enregistrés.' : 'Le produit a été ajouté.';
    await loadProducts();
  } catch (error) {
    formMessage.textContent = error.message;
  }
});

document.getElementById('cancelEditButton').addEventListener('click', resetProductForm);
document.getElementById('cancelEventEdit').addEventListener('click', resetEventForm);
eventForm.addEventListener('submit', async event => {
  event.preventDefault();
  eventMessage.textContent = '';
  const eventId = document.getElementById('eventId').value;
  const data = {
    title: document.getElementById('eventTitle').value,
    date: document.getElementById('eventDate').value,
    location: document.getElementById('eventLocation').value,
    description: document.getElementById('eventDescription').value
  };
  try {
    await apiRequest(eventId ? `/api/admin/events/${encodeURIComponent(eventId)}` : '/api/admin/events', {
      method: eventId ? 'PUT' : 'POST',
      body: JSON.stringify(data)
    });
    resetEventForm();
    await loadEvents();
    eventMessage.textContent = eventId ? 'Les changements ont été enregistrés.' : "L'événement a été ajouté.";
  } catch (error) {
    eventMessage.textContent = error.message;
  }
});

document.getElementById('chooseCarouselImage').addEventListener('click', () => {
  document.getElementById('carouselImageInput').click();
});
document.getElementById('carouselImageInput').addEventListener('change', event => {
  const [file] = event.target.files;
  if (!file) return;
  if (selectedCarouselImage?.previewUrl) URL.revokeObjectURL(selectedCarouselImage.previewUrl);
  selectedCarouselImage = { file, previewUrl: URL.createObjectURL(file) };
  showCarouselImage(selectedCarouselImage.previewUrl);
});

document.getElementById('cancelCarouselEdit').addEventListener('click', resetCarouselForm);
carouselForm.addEventListener('submit', async event => {
  event.preventDefault();
  carouselMessage.textContent = '';
  const carouselId = document.getElementById('carouselId').value;
  const data = {
    title: document.getElementById('carouselTitle').value,
    label: document.getElementById('carouselLabel').value,
    tag: document.getElementById('carouselTag').value,
    alt: document.getElementById('carouselAlt').value,
    image: currentCarouselImage
  };
  try {
    if (selectedCarouselImage) {
      [data.image] = await uploadImages([selectedCarouselImage.file]);
    } else if (!data.image) {
      throw new Error('Choisissez une photo pour le carrousel.');
    }
    await apiRequest(carouselId ? `/api/admin/carousel/${encodeURIComponent(carouselId)}` : '/api/admin/carousel', {
      method: carouselId ? 'PUT' : 'POST',
      body: JSON.stringify(data)
    });
    resetCarouselForm();
    await loadCarousel();
    carouselMessage.textContent = carouselId ? 'Les changements ont été enregistrés.' : 'La photo a été ajoutée au carrousel.';
  } catch (error) {
    carouselMessage.textContent = error.message;
  }
});

apiRequest('/api/admin/session')
  .then(result => setAuthenticated(result.authenticated))
  .catch(() => {
    loginMessage.textContent = 'Le serveur est indisponible.';
  });
