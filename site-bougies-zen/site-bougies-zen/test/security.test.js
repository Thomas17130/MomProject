import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let serverProcess;
let baseUrl;

before(async () => {
  const port = await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port: availablePort } = probe.address();
      probe.close(error => error ? reject(error) : resolve(availablePort));
    });
  });
  serverProcess = spawn(process.execPath, ['server.js'], {
    cwd: root,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      TRUST_PROXY_HOPS: '1',
      PUBLIC_ORIGIN: `https://127.0.0.1:${port}`,
      SESSION_SECRET: 'test-session-secret-with-at-least-32-characters',
      ADMIN_PASSWORD: 'test-admin-password-with-more-than-16-characters',
      SMTP_HOST: '',
      SMTP_USER: '',
      SMTP_PASS: '',
      SMTP_FROM: '',
      CONTACT_TO: ''
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let output = '';
  baseUrl = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Server did not start: ${output}`)), 10_000);
    serverProcess.stdout.on('data', chunk => {
      output += chunk.toString();
      const match = output.match(/http:\/\/localhost:(\d+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(`http://127.0.0.1:${match[1]}`);
      }
    });
    serverProcess.stderr.on('data', chunk => { output += chunk.toString(); });
    serverProcess.once('error', error => {
      clearTimeout(timeout);
      reject(error);
    });
    serverProcess.once('exit', code => {
      clearTimeout(timeout);
      reject(new Error(`Server exited with code ${code}: ${output}`));
    });
  });
});

after(async () => {
  if (!serverProcess || serverProcess.exitCode !== null) return;
  serverProcess.kill();
  await once(serverProcess, 'exit');
});

function forwardedOriginHeaders() {
  return {
    Origin: baseUrl.replace(/^http:/, 'https:'),
    'X-Forwarded-Proto': 'https'
  };
}

test('startup refuses weak secrets without exposing their values', () => {
  const result = spawnSync(process.execPath, ['server.js'], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: '3000',
      PUBLIC_ORIGIN: 'https://example.com',
      SESSION_SECRET: 'too-short',
      ADMIN_PASSWORD: 'weak-admin-password'
    }
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /Configuration invalide/);
  assert.doesNotMatch(result.stderr, /too-short|weak-admin-password/);
});

test('production startup requires an explicit HTTPS public origin', () => {
  const result = spawnSync(process.execPath, ['server.js'], {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: '3000',
      PUBLIC_ORIGIN: '',
      SESSION_SECRET: 'test-session-secret-with-at-least-32-characters',
      ADMIN_PASSWORD: 'test-admin-password-with-more-than-16-characters'
    }
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /PUBLIC_ORIGIN/);
});

test('security headers are set and public pages do not expose the admin link', async () => {
  const response = await fetch(`${baseUrl}/`);
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.match(response.headers.get('permissions-policy'), /camera=\(\)/);
  assert.ok(response.headers.has('strict-transport-security'));
  assert.doesNotMatch(html, /href=["']admin\.html["']/);
});

test('public pages have distinct SEO titles, descriptions, and social metadata', async () => {
  const pages = ['/', '/catalogue.html', '/eft.html', '/lahochi.html', '/produit.html'];
  const titles = [];

  for (const page of pages) {
    const response = await fetch(`${baseUrl}${page}`);
    const html = await response.text();
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
    const description = html.match(/<meta name="description" content="([^"]+)">/)?.[1];

    assert.equal(response.status, 200);
    assert.ok(title);
    assert.ok(description && description.length >= 100);
    assert.match(html, /<meta property="og:title" content=/);
    assert.match(html, /<meta property="og:description" content=/);
    titles.push(title);
  }

  assert.equal(new Set(titles).size, pages.length);
});

test('admin page is directly accessible but marked private and not cacheable', async () => {
  const response = await fetch(`${baseUrl}/admin.html`);

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
});

test('EFT and LaHoChi pages are linked in the public navigation and served', async () => {
  const homepage = await fetch(`${baseUrl}/`).then(response => response.text());
  assert.match(homepage, /Mes autres pratiques/);
  assert.match(homepage, /href="eft\.html"/);
  assert.match(homepage, /href="lahochi\.html"/);
  assert.doesNotMatch(homepage, /images\/pratiques\/(eft|lahochi)\.png/);

  for (const [filename, heading, image] of [
    ['eft.html', 'EFT', 'images/pratiques/eft.png'],
    ['lahochi.html', 'LaHoChi', 'images/pratiques/lahochi.png']
  ]) {
    const response = await fetch(`${baseUrl}/${filename}`);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, new RegExp(`<h1>${heading}</h1>`));
    assert.ok(html.includes(image));
    assert.match(html, /Mes autres pratiques/);
  }
});

test('admin authentication enforces origin and creates a protected session', async () => {
  const noOrigin = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-Proto': 'https' },
    body: JSON.stringify({ password: 'wrong-password' })
  });
  assert.equal(noOrigin.status, 403);

  const mismatchedOrigin = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://attacker.example',
      'X-Forwarded-Proto': 'https'
    },
    body: JSON.stringify({ password: 'wrong-password' })
  });
  assert.equal(mismatchedOrigin.status, 403);

  const spoofedHost = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...forwardedOriginHeaders(),
      Host: 'attacker.example'
    },
    body: JSON.stringify({ password: 'wrong-password' })
  });
  assert.equal(spoofedHost.status, 403);

  const wrongPassword = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...forwardedOriginHeaders() },
    body: JSON.stringify({ password: 'wrong-password' })
  });
  assert.equal(wrongPassword.status, 401);

  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...forwardedOriginHeaders() },
    body: JSON.stringify({ password: 'test-admin-password-with-more-than-16-characters' })
  });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get('set-cookie');
  assert.match(setCookie, /^__Host-manoucrea\.sid=/);
  assert.match(setCookie, /;\s*Secure/i);
  assert.match(setCookie, /;\s*HttpOnly/i);
  assert.match(setCookie, /;\s*SameSite=Strict/i);
  assert.match(setCookie, /;\s*Path=\//i);
  const cookie = setCookie.split(';', 1)[0];
  assert.ok(cookie);

  const adminSession = await fetch(`${baseUrl}/api/admin/session`, {
    headers: { Cookie: cookie }
  });
  assert.deepEqual(await adminSession.json(), { authenticated: true });

  const invalidProduct = await fetch(`${baseUrl}/api/admin/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...forwardedOriginHeaders(),
      Cookie: cookie
    },
    body: JSON.stringify({
      name: 'Test',
      ref: 'TEST-001',
      category: 'cadres',
      price: 10,
      description: 'Test',
      image: 'http://example.com/image.jpg'
    })
  });
  assert.equal(invalidProduct.status, 400);

  const logout = await fetch(`${baseUrl}/api/admin/logout`, {
    method: 'POST',
    headers: { ...forwardedOriginHeaders(), Cookie: cookie }
  });
  assert.equal(logout.status, 200);
  assert.equal(logout.headers.get('cache-control'), 'no-store');

  const loggedOutSession = await fetch(`${baseUrl}/api/admin/session`, {
    headers: { Cookie: cookie }
  });
  assert.deepEqual(await loggedOutSession.json(), { authenticated: false });

  const mutationAfterLogout = await fetch(`${baseUrl}/api/admin/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...forwardedOriginHeaders(),
      Cookie: cookie
    },
    body: JSON.stringify({})
  });
  assert.equal(mutationAfterLogout.status, 401);
});

test('admin mutations require an authenticated session', async () => {
  const response = await fetch(`${baseUrl}/api/admin/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...forwardedOriginHeaders() },
    body: JSON.stringify({})
  });

  assert.equal(response.status, 401);
});

test('request validation rejects oversized and malformed JSON and unconfigured email', async () => {
  const oversized = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...forwardedOriginHeaders() },
    body: JSON.stringify({ password: 'x'.repeat(40_000) })
  });
  assert.equal(oversized.status, 413);

  const malformed = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...forwardedOriginHeaders() },
    body: '{'
  });
  assert.equal(malformed.status, 400);

  const noSmtp = await fetch(`${baseUrl}/api/contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...forwardedOriginHeaders() },
    body: JSON.stringify({
      firstName: 'Test',
      lastName: 'Visiteur',
      email: 'test@hotmail.fr',
      phone: '+33 6 12 34 56 78',
      message: 'Test',
      receiveCopy: true
    })
  });
  assert.equal(noSmtp.status, 503);

  const invalidPhone = await fetch(`${baseUrl}/api/contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...forwardedOriginHeaders() },
    body: JSON.stringify({
      firstName: 'Test',
      lastName: 'Visiteur',
      email: 'test@hotmail.fr',
      phone: 'tel:123',
      message: 'Test',
      receiveCopy: false
    })
  });
  assert.equal(invalidPhone.status, 400);
});

test('admin can manage events, carousel entries, and products with multiple images', async () => {
  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...forwardedOriginHeaders() },
    body: JSON.stringify({ password: 'test-admin-password-with-more-than-16-characters' })
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';', 1)[0];
  const adminHeaders = {
    'Content-Type': 'application/json',
    ...forwardedOriginHeaders(),
    Cookie: cookie
  };

  const eventResponse = await fetch(`${baseUrl}/api/admin/events`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      title: 'Marché de test',
      date: '2099-06-15',
      location: 'La Rochelle',
      description: 'Un événement de vérification.'
    })
  });
  assert.equal(eventResponse.status, 201);
  const event = await eventResponse.json();
  const events = await fetch(`${baseUrl}/api/events`).then(response => response.json());
  assert.ok(events.some(item => item.id === event.id));
  const deleteEvent = await fetch(`${baseUrl}/api/admin/events/${event.id}`, {
    method: 'DELETE',
    headers: adminHeaders
  });
  assert.equal(deleteEvent.status, 204);

  const carouselResponse = await fetch(`${baseUrl}/api/admin/carousel`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      title: 'Photo de test',
      label: 'Test',
      tag: 'Création',
      alt: 'Photo de vérification du carrousel',
      image: 'images/carousel/cadres.jpg'
    })
  });
  assert.equal(carouselResponse.status, 201);
  const carouselItem = await carouselResponse.json();
  const carousel = await fetch(`${baseUrl}/api/carousel`).then(response => response.json());
  assert.ok(carousel.some(item => item.id === carouselItem.id));
  const deleteCarouselItem = await fetch(`${baseUrl}/api/admin/carousel/${carouselItem.id}`, {
    method: 'DELETE',
    headers: adminHeaders
  });
  assert.equal(deleteCarouselItem.status, 204);

  const productResponse = await fetch(`${baseUrl}/api/admin/products`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      name: 'Création de test',
      ref: 'TEST-MULTI',
      category: 'cadres',
      price: 12.5,
      description: 'Produit de vérification des photos multiples.',
      images: ['images/carousel/cadres.jpg', 'images/carousel/tendresse.jpg']
    })
  });
  assert.equal(productResponse.status, 201);
  const product = await productResponse.json();
  assert.equal(product.image, product.images[0]);
  assert.equal(product.images.length, 2);
  const deleteProduct = await fetch(`${baseUrl}/api/admin/products/${product.id}`, {
    method: 'DELETE',
    headers: adminHeaders
  });
  assert.equal(deleteProduct.status, 204);

  const imageForm = new FormData();
  imageForm.append('images', new Blob([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  ], { type: 'image/png' }), 'test.png');
  const uploadResponse = await fetch(`${baseUrl}/api/admin/images`, {
    method: 'POST',
    headers: {
      ...forwardedOriginHeaders(),
      Cookie: cookie
    },
    body: imageForm
  });
  assert.equal(uploadResponse.status, 201);
  const uploadedImage = (await uploadResponse.json()).images[0];
  try {
    const publicImageResponse = await fetch(`${baseUrl}${uploadedImage}`);
    assert.equal(publicImageResponse.status, 200);
    assert.equal(publicImageResponse.headers.get('content-type'), 'image/png');
  } finally {
    await fs.unlink(path.join(root, 'images', 'uploads', path.basename(uploadedImage)));
  }
});
