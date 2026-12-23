const categoryLabels = {
  cadres: 'Cadres',
  composition: 'Composition',
  noel: 'Noël',
  'plaisir-offrir': "Plaisir d'offrir",
  'portes-cles': 'Portes clés',
  serenite: 'Sérénité',
  tendresse: 'Tendresse'
};
const detail = document.getElementById('productDetail');
const productId = new URLSearchParams(window.location.search).get('id');

function updateMeta(attribute, key, content) {
  let meta = document.querySelector(`meta[${attribute}="${key}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute(attribute, key);
    document.head.append(meta);
  }
  meta.setAttribute('content', content);
}

function showError(message) {
  const paragraph = document.createElement('p');
  paragraph.className = 'empty-state';
  paragraph.textContent = message;
  detail.replaceChildren(paragraph);
}

if (!productId) {
  showError('Aucune création n’a été sélectionnée.');
} else {
  fetch(`/api/products/${encodeURIComponent(productId)}`)
    .then(response => {
      if (!response.ok) throw new Error('Cette création est introuvable.');
      return response.json();
    })
    .then(product => {
      document.title = `${product.name} | Création artisanale — ManouCréa`;
      const images = product.images || [product.image];
      const seoDescription = `${product.name}, création artisanale faite main par ManouCréa. ${product.description}`
        .replace(/\s+/g, ' ')
        .trim();
      const metaDescription = seoDescription.length > 160
        ? `${seoDescription.slice(0, 157).trimEnd()}…`
        : seoDescription;
      const imageUrl = new URL(images[0], window.location.href).href;
      updateMeta('name', 'description', metaDescription);
      updateMeta('property', 'og:title', document.title);
      updateMeta('property', 'og:description', metaDescription);
      updateMeta('property', 'og:image', imageUrl);
      updateMeta('name', 'twitter:title', document.title);
      updateMeta('name', 'twitter:description', metaDescription);
      updateMeta('name', 'twitter:image', imageUrl);
      const image = document.createElement('img');
      image.className = 'product-detail-image';
      image.src = images[0];
      image.alt = product.name;
      const imageLink = document.createElement('a');
      imageLink.className = 'product-detail-image-link';
      imageLink.href = images[0];
      imageLink.target = '_blank';
      imageLink.rel = 'noopener';
      imageLink.setAttribute('aria-label', `Agrandir la photo de ${product.name}`);
      imageLink.append(image);
      const gallery = document.createElement('div');
      gallery.className = 'product-detail-gallery';
      gallery.append(imageLink);
      if (images.length > 1) {
        const thumbnails = document.createElement('div');
        thumbnails.className = 'product-detail-thumbnails';
        thumbnails.setAttribute('aria-label', 'Autres photos du produit');
        images.forEach((imageUrl, index) => {
          const thumbnail = document.createElement('button');
          thumbnail.className = 'product-detail-thumbnail';
          thumbnail.type = 'button';
          thumbnail.setAttribute('aria-label', `Afficher la photo ${index + 1} sur ${images.length}`);
          thumbnail.setAttribute('aria-pressed', String(index === 0));
          const thumbnailImage = document.createElement('img');
          thumbnailImage.src = imageUrl;
          thumbnailImage.alt = '';
          thumbnail.append(thumbnailImage);
          thumbnail.addEventListener('click', () => {
            image.src = imageUrl;
            imageLink.href = imageUrl;
            thumbnails.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', 'false'));
            thumbnail.setAttribute('aria-pressed', 'true');
          });
          thumbnails.append(thumbnail);
        });
        gallery.append(thumbnails);
      }

      const content = document.createElement('div');
      content.className = 'product-detail-copy';
      const category = document.createElement('p');
      category.className = 'eyebrow';
      category.textContent = categoryLabels[product.category] || product.category;
      const name = document.createElement('h1');
      name.textContent = product.name;
      const reference = document.createElement('p');
      reference.className = 'detail-reference';
      reference.textContent = `Référence ${product.ref}`;
      const price = document.createElement('p');
      price.className = 'detail-price';
      price.textContent = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(product.price);
      const descriptionLabel = document.createElement('h2');
      descriptionLabel.textContent = 'Description';
      const description = document.createElement('p');
      description.className = 'detail-description';
      description.textContent = product.description;
      const contact = document.createElement('a');
      contact.className = 'btn btn-dark';
      contact.href = `index.html#contact`;
      contact.textContent = 'Poser une question';
      content.append(category, name, reference, price, descriptionLabel, description, contact);
      detail.replaceChildren(gallery, content);
    })
    .catch(error => showError(error.message));
}
