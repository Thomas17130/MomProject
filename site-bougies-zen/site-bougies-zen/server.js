import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import session from 'express-session';
import helmet from 'helmet';
import memorystore from 'memorystore';
import nodemailer from 'nodemailer';

dotenv.config();

const root = path.dirname(fileURLToPath(import.meta.url));
const dataFile = path.join(root, 'data', 'products.json');
const eventsFile = path.join(root, 'data', 'events.json');
const carouselFile = path.join(root, 'data', 'carousel.json');
const uploadsDirectory = path.join(root, 'images', 'uploads');
const port = process.env.PORT ? Number(process.env.PORT) : 3000;
const isProduction = process.env.NODE_ENV === 'production';
const trustProxyHops = process.env.TRUST_PROXY_HOPS === undefined
  ? 0
  : Number(process.env.TRUST_PROXY_HOPS);
const publicOrigin = process.env.PUBLIC_ORIGIN || '';
let parsedPublicOrigin;
try {
  const parsedOrigin = new URL(publicOrigin);
  if (
    parsedOrigin.protocol === 'https:' &&
    parsedOrigin.origin === publicOrigin &&
    !parsedOrigin.username &&
    !parsedOrigin.password
  ) {
    parsedPublicOrigin = parsedOrigin;
  }
} catch {
  // An absent or invalid origin is rejected by the production configuration check below.
}
const sessionCookieName = isProduction ? '__Host-manoucrea.sid' : 'manoucrea.sid';
const categories = new Set([
  'cadres', 'composition', 'noel', 'plaisir-offrir',
  'portes-cles', 'serenite', 'tendresse'
]);
const publicFiles = new Set([
  'index.html', 'catalogue.html', 'produit.html', 'eft.html', 'lahochi.html', 'admin.html',
  'style.css', 'script.js', 'catalogue.js', 'produit.js', 'admin.js'
]);

if (
  !Number.isInteger(port) || port < 0 || port > 65535 ||
  !Number.isInteger(trustProxyHops) || trustProxyHops < 0 ||
  (isProduction && !parsedPublicOrigin) ||
  !process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32 ||
  process.env.SESSION_SECRET.startsWith('replace-with-') ||
  !process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 16 ||
  process.env.ADMIN_PASSWORD.startsWith('replace-with-')
) {
  console.error('Configuration invalide : vérifiez PORT, TRUST_PROXY_HOPS, PUBLIC_ORIGIN (origine HTTPS en production), SESSION_SECRET (32 caractères minimum) et ADMIN_PASSWORD (16 caractères minimum).');
  process.exit(1);
}

const app = express();
const MemoryStore = memorystore(session);
app.disable('x-powered-by');
app.set('trust proxy', trustProxyHops);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      scriptSrcAttr: ["'none'"],
      styleSrc: ["'self'", 'https://fonts.googleapis.com'],
      styleSrcAttr: ["'none'"],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'https:', 'blob:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: isProduction ? [] : null
    }
  },
  hsts: isProduction ? undefined : false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  xFrameOptions: { action: 'deny' }
}));
app.use((req, res, next) => {
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(express.json({ limit: '32kb' }));
app.use(session({
  name: sessionCookieName,
  secret: process.env.SESSION_SECRET,
  store: new MemoryStore({
    checkPeriod: 60 * 60 * 1000,
    max: 500,
    ttl: 8 * 60 * 60 * 1000,
    stale: false
  }),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'strict',
    secure: isProduction,
    path: '/',
    maxAge: 8 * 60 * 60 * 1000
  }
}));
app.use('/api/admin', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
});

function sameOrigin(req, res, next) {
  const requestHost = req.get('host');
  const expectedOrigin = isProduction
    ? publicOrigin
    : `${req.protocol}://${requestHost}`;
  const expectedHost = isProduction ? parsedPublicOrigin.host : requestHost;
  if (
    req.get('origin') !== expectedOrigin ||
    requestHost?.toLowerCase() !== expectedHost.toLowerCase()
  ) {
    return res.status(403).json({ error: 'Requête refusée.' });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.admin) {
    return res.status(401).json({ error: 'Authentification requise.' });
  }
  next();
}

async function readProducts() {
  return JSON.parse(await fs.readFile(dataFile, 'utf8'));
}

async function writeProducts(products) {
  const temporaryFile = `${dataFile}.tmp`;
  await fs.writeFile(temporaryFile, JSON.stringify(products, null, 2), 'utf8');
  await fs.rename(temporaryFile, dataFile);
}

async function readJsonFile(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

async function writeJsonFile(file, data) {
  const temporaryFile = `${file}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(temporaryFile, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(temporaryFile, file);
}

function normalizeImage(image) {
  if (typeof image !== 'string' || !image.trim() || image.length > 2048) {
    throw new Error('Choisissez au moins une photo valide.');
  }
  const value = image.trim();
  if (/^\/?images\/[A-Za-z0-9._/-]+$/.test(value) && !value.includes('..')) return value;
  let imageUrl;
  try {
    imageUrl = new URL(value);
  } catch {
    throw new Error('La photo doit être une image du site ou une adresse URL HTTPS complète.');
  }
  if (imageUrl.protocol !== 'https:' || imageUrl.username || imageUrl.password) {
    throw new Error('La photo doit être une image du site ou une adresse URL HTTPS valide.');
  }
  return value;
}

function normalizeProduct(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Les informations du produit sont invalides.');
  }

  const name = String(input.name || '').trim();
  const ref = String(input.ref || '').trim();
  const category = String(input.category || '').trim();
  const description = String(input.description || '').trim();
  const images = Array.isArray(input.images)
    ? input.images
    : (input.image ? [input.image] : []);
  const price = Number(input.price);

  if (!name || name.length > 120) throw new Error('Le nom est obligatoire (120 caractères maximum).');
  if (!ref || ref.length > 180) throw new Error('La référence est obligatoire (180 caractères maximum).');
  if (!categories.has(category)) throw new Error('Choisissez une catégorie valide.');
  if (!Number.isFinite(price) || price < 0 || price > 100000) throw new Error('Le prix est invalide.');
  if (!description || description.length > 5000) throw new Error('La description est obligatoire (5 000 caractères maximum).');

  if (!images.length || images.length > 10) throw new Error('Ajoutez entre 1 et 10 photos au produit.');
  const normalizedImages = images.map(normalizeImage);

  return { name, ref, category, price, description, image: normalizedImages[0], images: normalizedImages };
}

function normalizeEvent(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Les informations de l’événement sont invalides.');
  }
  const title = String(input.title || '').trim();
  const date = String(input.date || '').trim();
  const location = String(input.location || '').trim();
  const description = String(input.description || '').trim();
  const parsedDate = new Date(`${date}T00:00:00Z`);
  if (!title || title.length > 100) throw new Error('Le nom est obligatoire (100 caractères maximum).');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    throw new Error('Choisissez une date valide.');
  }
  if (!location || location.length > 150) throw new Error('Le lieu est obligatoire (150 caractères maximum).');
  if (!description || description.length > 1000) throw new Error('La description est obligatoire (1 000 caractères maximum).');
  return { title, date, location, description };
}

function normalizeCarouselItem(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Les informations de la photo sont invalides.');
  }
  const title = String(input.title || '').trim();
  const label = String(input.label || '').trim();
  const tag = String(input.tag || '').trim();
  const alt = String(input.alt || '').trim();
  if (!title || title.length > 100) throw new Error('Le titre est obligatoire (100 caractères maximum).');
  if (!label || label.length > 100) throw new Error('L’étiquette est obligatoire (100 caractères maximum).');
  if (!tag || tag.length > 100) throw new Error('La catégorie est obligatoire (100 caractères maximum).');
  if (!alt || alt.length > 250) throw new Error('La description de la photo est obligatoire (250 caractères maximum).');
  return { title, label, tag, alt, image: normalizeImage(input.image) };
}

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 10 },
  fileFilter(req, file, callback) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      return callback(Object.assign(new Error('Seules les images JPG, PNG ou WebP sont acceptées.'), { status: 400 }));
    }
    callback(null, true);
  }
});

function uploadedImageExtension(file) {
  const bytes = file.buffer;
  if (file.mimetype === 'image/jpeg' && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (
    file.mimetype === 'image/png' &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) return 'png';
  if (
    file.mimetype === 'image/webp' &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  ) return 'webp';
  return null;
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: true,
  legacyHeaders: false
});
const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false
});

app.get('/api/products', async (req, res, next) => {
  try {
    res.json(await readProducts());
  } catch (error) {
    next(error);
  }
});

app.get('/api/products/:id', async (req, res, next) => {
  try {
    const product = (await readProducts()).find(item => item.id === req.params.id);
    if (!product) return res.status(404).json({ error: 'Produit introuvable.' });
    res.json(product);
  } catch (error) {
    next(error);
  }
});

app.get('/api/events', async (req, res, next) => {
  try {
    res.json(await readJsonFile(eventsFile));
  } catch (error) {
    next(error);
  }
});

app.get('/api/carousel', async (req, res, next) => {
  try {
    res.json(await readJsonFile(carouselFile));
  } catch (error) {
    next(error);
  }
});

app.get('/api/admin/session', (req, res) => {
  res.json({ authenticated: Boolean(req.session.admin) });
});

app.post('/api/admin/login', sameOrigin, loginLimiter, (req, res, next) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length > 1024) return res.status(400).json({ error: 'Mot de passe invalide.' });
  const submittedDigest = crypto.createHash('sha256').update(password).digest();
  const configuredDigest = crypto.createHash('sha256').update(process.env.ADMIN_PASSWORD).digest();
  if (!crypto.timingSafeEqual(submittedDigest, configuredDigest)) {
    return res.status(401).json({ error: 'Mot de passe incorrect.' });
  }

  req.session.regenerate(error => {
    if (error) return next(error);
    req.session.admin = true;
    req.session.save(saveError => {
      if (saveError) return next(saveError);
      res.json({ authenticated: true });
    });
  });
});

app.post('/api/admin/logout', sameOrigin, requireAdmin, (req, res, next) => {
  req.session.destroy(error => {
    if (error) return next(error);
    res.clearCookie(sessionCookieName, {
      httpOnly: true,
      sameSite: 'strict',
      secure: isProduction,
      path: '/'
    });
    res.json({ authenticated: false });
  });
});

app.post('/api/admin/images', sameOrigin, requireAdmin, (req, res, next) => {
  imageUpload.array('images', 10)(req, res, async error => {
    if (error) return next(error);
    try {
      if (!req.files?.length) return res.status(400).json({ error: 'Choisissez au moins une photo.' });
      const extensions = req.files.map(uploadedImageExtension);
      if (extensions.some(extension => !extension)) {
        return res.status(400).json({ error: 'Le contenu d’une photo ne correspond pas à son format.' });
      }
      await fs.mkdir(uploadsDirectory, { recursive: true });
      const images = [];
      for (let index = 0; index < req.files.length; index += 1) {
        const filename = `${crypto.randomUUID()}.${extensions[index]}`;
        await fs.writeFile(path.join(uploadsDirectory, filename), req.files[index].buffer, { flag: 'wx' });
        images.push(`/images/uploads/${filename}`);
      }
      res.status(201).json({ images });
    } catch (uploadError) {
      next(uploadError);
    }
  });
});

app.post('/api/admin/products', sameOrigin, requireAdmin, async (req, res, next) => {
  try {
    const product = { id: crypto.randomUUID(), ...normalizeProduct(req.body) };
    const products = await readProducts();
    products.unshift(product);
    await writeProducts(products);
    res.status(201).json(product);
  } catch (error) {
    if (error instanceof Error && !error.code) return res.status(400).json({ error: error.message });
    next(error);
  }
});

app.put('/api/admin/products/:id', sameOrigin, requireAdmin, async (req, res, next) => {
  try {
    const products = await readProducts();
    const index = products.findIndex(item => item.id === req.params.id);
    if (index === -1) return res.status(404).json({ error: 'Produit introuvable.' });
    products[index] = { id: req.params.id, ...normalizeProduct(req.body) };
    await writeProducts(products);
    res.json(products[index]);
  } catch (error) {
    if (error instanceof Error && !error.code) return res.status(400).json({ error: error.message });
    next(error);
  }
});

app.post('/api/admin/events', sameOrigin, requireAdmin, async (req, res, next) => {
  try {
    const event = { id: crypto.randomUUID(), ...normalizeEvent(req.body) };
    const events = await readJsonFile(eventsFile);
    events.push(event);
    await writeJsonFile(eventsFile, events);
    res.status(201).json(event);
  } catch (error) {
    if (error instanceof Error && !error.code) return res.status(400).json({ error: error.message });
    next(error);
  }
});

app.put('/api/admin/events/:id', sameOrigin, requireAdmin, async (req, res, next) => {
  try {
    const events = await readJsonFile(eventsFile);
    const index = events.findIndex(event => event.id === req.params.id);
    if (index === -1) return res.status(404).json({ error: 'Événement introuvable.' });
    events[index] = { id: req.params.id, ...normalizeEvent(req.body) };
    await writeJsonFile(eventsFile, events);
    res.json(events[index]);
  } catch (error) {
    if (error instanceof Error && !error.code) return res.status(400).json({ error: error.message });
    next(error);
  }
});

app.delete('/api/admin/events/:id', sameOrigin, requireAdmin, async (req, res, next) => {
  try {
    const events = await readJsonFile(eventsFile);
    const remaining = events.filter(event => event.id !== req.params.id);
    if (remaining.length === events.length) return res.status(404).json({ error: 'Événement introuvable.' });
    await writeJsonFile(eventsFile, remaining);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.post('/api/admin/carousel', sameOrigin, requireAdmin, async (req, res, next) => {
  try {
    const item = { id: crypto.randomUUID(), ...normalizeCarouselItem(req.body) };
    const items = await readJsonFile(carouselFile);
    items.push(item);
    await writeJsonFile(carouselFile, items);
    res.status(201).json(item);
  } catch (error) {
    if (error instanceof Error && !error.code) return res.status(400).json({ error: error.message });
    next(error);
  }
});

app.put('/api/admin/carousel/:id', sameOrigin, requireAdmin, async (req, res, next) => {
  try {
    const items = await readJsonFile(carouselFile);
    const index = items.findIndex(item => item.id === req.params.id);
    if (index === -1) return res.status(404).json({ error: 'Photo introuvable dans le carrousel.' });
    items[index] = { id: req.params.id, ...normalizeCarouselItem(req.body) };
    await writeJsonFile(carouselFile, items);
    res.json(items[index]);
  } catch (error) {
    if (error instanceof Error && !error.code) return res.status(400).json({ error: error.message });
    next(error);
  }
});

app.delete('/api/admin/carousel/:id', sameOrigin, requireAdmin, async (req, res, next) => {
  try {
    const items = await readJsonFile(carouselFile);
    const remaining = items.filter(item => item.id !== req.params.id);
    if (remaining.length === items.length) return res.status(404).json({ error: 'Photo introuvable dans le carrousel.' });
    await writeJsonFile(carouselFile, remaining);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.delete('/api/admin/products/:id', sameOrigin, requireAdmin, async (req, res, next) => {
  try {
    const products = await readProducts();
    const remaining = products.filter(item => item.id !== req.params.id);
    if (remaining.length === products.length) return res.status(404).json({ error: 'Produit introuvable.' });
    await writeProducts(remaining);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.post('/api/contact', sameOrigin, contactLimiter, async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
  const lastName = typeof body.lastName === 'string' ? body.lastName.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const receiveCopy = body.receiveCopy === true;
  if (
    !firstName || firstName.length > 60 || /[\u0000-\u001f\u007f]/.test(firstName) ||
    !lastName || lastName.length > 60 || /[\u0000-\u001f\u007f]/.test(lastName) ||
    !email || email.length > 254 ||
    !phone || phone.length > 25 || !/^[0-9+(). -]+$/.test(phone) ||
    (phone.match(/\d/g) || []).length < 7 || (phone.match(/\d/g) || []).length > 15 ||
    !message || message.length > 5000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(message)
  ) {
    return res.status(400).json({ error: 'Vérifiez les champs du formulaire.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Adresse e-mail invalide.' });
  }

  const requiredMailSettings = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM', 'CONTACT_TO'];
  if (requiredMailSettings.some(key => !process.env[key])) {
    return res.status(503).json({ error: 'L’envoi du formulaire n’est pas encore configuré.' });
  }

  try {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      disableFileAccess: true,
      disableUrlAccess: true,
      tls: { rejectUnauthorized: true }
    });
    await transporter.sendMail({
      from: process.env.SMTP_FROM,
      to: process.env.CONTACT_TO,
      ...(receiveCopy ? { bcc: email } : {}),
      replyTo: { name: `${firstName} ${lastName}`, address: email },
      subject: 'Nouveau message reçu via le site ManouCréa',
      text: `Prénom : ${firstName}\nNom : ${lastName}\nE-mail : ${email}\nTéléphone : ${phone}\n\nMessage :\n${message}`
    });
    res.json({
      sent: true,
      message: receiveCopy
        ? 'Votre message a bien été envoyé. Une copie vous a été adressée.'
        : 'Votre message a bien été envoyé.'
    });
  } catch (error) {
    console.error('Échec de l’envoi SMTP :', error.message);
    res.status(502).json({ error: 'Le message n’a pas pu être envoyé. Réessayez plus tard.' });
  }
});

app.get(['/','/index.html','/catalogue.html','/produit.html','/eft.html','/lahochi.html','/admin.html','/style.css','/script.js','/catalogue.js','/produit.js','/admin.js'], (req, res, next) => {
  const requestedFile = req.path === '/' ? 'index.html' : req.path.slice(1);
  if (!publicFiles.has(requestedFile)) return next();
  if (requestedFile === 'admin.html') {
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow');
  }
  res.sendFile(path.join(root, requestedFile));
});
app.use('/images', express.static(path.join(root, 'images'), { index: false, dotfiles: 'deny' }));

app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) return next(error);
  if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'Chaque image doit peser au maximum 8 Mo.' });
  }
  if (error instanceof multer.MulterError) {
    return res.status(400).json({ error: 'Sélection d’images invalide (10 fichiers maximum).' });
  }
  if (error.status === 400) return res.status(400).json({ error: error.message });
  if (error.status === 413) return res.status(413).json({ error: 'La requête est trop volumineuse.' });
  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    return res.status(400).json({ error: 'Le corps JSON de la requête est invalide.' });
  }
  res.status(500).json({ error: 'Une erreur serveur est survenue.' });
});

const server = app.listen(port, '0.0.0.0', () => {
  const address = server.address();
  console.log(`ManouCréa disponible sur http://localhost:${address.port}`);
});
