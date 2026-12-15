/* ============ AUTH ============ */
const AUTH_KEY = 'admin_session';
const PASS_HASH_KEY = 'admin_pass_hash';
const SESSION_TTL = 2 * 60 * 60 * 1000;

async function sha256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function getStoredHash() {
  let h = localStorage.getItem(PASS_HASH_KEY);
  if (!h) { h = await sha256('admin123'); localStorage.setItem(PASS_HASH_KEY, h); }
  return h;
}
function isAuthenticated() {
  const raw = localStorage.getItem(AUTH_KEY);
  if (!raw) return false;
  try { return JSON.parse(raw).exp > Date.now(); } catch { return false; }
}
async function tryLogin() {
  const pass = document.getElementById('login-password').value;
  const err = document.getElementById('login-error');
  const stored = await getStoredHash();
  const hash = await sha256(pass);
  if (hash === stored) {
    localStorage.setItem(AUTH_KEY, JSON.stringify({ exp: Date.now() + SESSION_TTL }));
    err.style.display = 'none';
    showApp();
  } else {
    err.style.display = 'block';
    document.getElementById('login-password').value = '';
  }
}
function logout() { localStorage.removeItem(AUTH_KEY); location.reload(); }
function showApp() {
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('admin-app').style.display = 'block';
  initAdmin();
}

/* ============ GITHUB ============ */
const STORAGE_KEY = 'gh_settings';
const API = 'https://api.github.com';
let ghSettings = {};
let games = [], movies = [], socials = [], about = {};
let shaCache = {};

async function ghGet(path) {
  const url = `${API}/repos/${ghSettings.user}/${ghSettings.repo}/contents/${path}?ref=${ghSettings.branch}`;
  const res = await fetch(url, { headers: { Authorization: `token ${ghSettings.token}` } });
  if (!res.ok) throw new Error(`GET ${path}: ${res.status}`);
  const data = await res.json();
  shaCache[path] = data.sha;
  return JSON.parse(decodeB64(data.content));
}
async function ghPut(path, content, message) {
  const body = {
    message,
    content: encodeB64(JSON.stringify(content, null, 2)),
    branch: ghSettings.branch,
  };
  if (shaCache[path]) body.sha = shaCache[path];
  const url = `${API}/repos/${ghSettings.user}/${ghSettings.repo}/contents/${path}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: { Authorization: `token ${ghSettings.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`PUT ${path}: ${res.status} ${await res.text()}`);
  const data = await res.json();
  shaCache[path] = data.content.sha;
}
async function ghPutBinary(path, base64Content, message) {
  const body = {
    message,
    content: base64Content,
    branch: ghSettings.branch,
  };
  // если файл уже существует — получаем sha
  try {
    const urlGet = `${API}/repos/${ghSettings.user}/${ghSettings.repo}/contents/${path}?ref=${ghSettings.branch}`;
    const r = await fetch(urlGet, { headers: { Authorization: `token ${ghSettings.token}` } });
    if (r.ok) {
      const d = await r.json();
      body.sha = d.sha;
    }
  } catch {}
  const url = `${API}/repos/${ghSettings.user}/${ghSettings.repo}/contents/${path}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: { Authorization: `token ${ghSettings.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`PUT ${path}: ${res.status} ${await res.text()}`);
}
const encodeB64 = s => btoa(unescape(encodeURIComponent(s)));
const decodeB64 = s => decodeURIComponent(escape(atob(s.replace(/\s/g, ''))));

/* ============ INIT ============ */
function initAdmin() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    ghSettings = JSON.parse(saved);
    document.getElementById('gh-user').value = ghSettings.user || '';
    document.getElementById('gh-repo').value = ghSettings.repo || '';
    document.getElementById('gh-branch').value = ghSettings.branch || 'main';
    document.getElementById('gh-token').value = ghSettings.token || '';
  }
  setupDragDrop();
  if (ghSettings.user && ghSettings.token) loadAllData();
}

function saveGhSettings() {
  ghSettings = {
    user: document.getElementById('gh-user').value.trim(),
    repo: document.getElementById('gh-repo').value.trim(),
    branch: document.getElementById('gh-branch').value.trim() || 'main',
    token: document.getElementById('gh-token').value.trim(),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(ghSettings));
  showStatus('Настройки сохранены', 'success');
  loadAllData();
}

async function loadAllData() {
  try {
    games = await ghGet('data/games.json').catch(() => []);
    movies = await ghGet('data/movies.json').catch(() => []);
    socials = await ghGet('data/socials.json').catch(() => []);
    about = await ghGet('data/about.json').catch(() => ({}));
    renderLists();
    fillAbout();
  } catch (e) { showStatus('Ошибка загрузки: ' + e.message, 'error'); }
}

/* ============ COVER UPLOAD ============ */
// Состояние загруженных обложек: { g: {base64, preview, path}, m: {...} }
const uploadState = { g: null, m: null };

function setupDragDrop() {
  ['g', 'm'].forEach(prefix => {
    const area = document.getElementById(prefix + '-upload-area');
    if (!area) return;
    ['dragenter', 'dragover'].forEach(evt => {
      area.addEventListener(evt, e => { e.preventDefault(); area.classList.add('dragover'); });
    });
    ['dragleave', 'drop'].forEach(evt => {
      area.addEventListener(evt, e => { e.preventDefault(); area.classList.remove('dragover'); });
    });
    area.addEventListener('drop', e => {
      const file = e.dataTransfer.files[0];
      if (file) processCover(file, prefix);
    });
  });
}

function handleCoverSelect(event, prefix) {
  const file = event.target.files[0];
  if (file) processCover(file, prefix);
}

async function processCover(file, prefix) {
  if (!file.type.startsWith('image/')) {
    return showStatus('Это не изображение', 'error');
  }
  try {
    const { base64, preview, width, height } = await compressImage(file);
    uploadState[prefix] = { base64, preview, width, height };
    showPreview(prefix, file.name, width, height, preview);
  } catch (e) {
    showStatus('Ошибка обработки изображения: ' + e.message, 'error');
  }
}

/**
 * Сжимает изображение в WebP 300x450 (2:3), возвращает base64 без префикса data:.
 */
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const TARGET_W = 300, TARGET_H = 450;
        const canvas = document.createElement('canvas');
        canvas.width = TARGET_W;
        canvas.height = TARGET_H;
        const ctx = canvas.getContext('2d');

        // cover-ресайз (заполняет полностью, обрезает лишнее)
        const scale = Math.max(TARGET_W / img.width, TARGET_H / img.height);
        const sw = TARGET_W / scale;
        const sh = TARGET_H / scale;
        const sx = (img.width - sw) / 2;
        const sy = (img.height - sh) / 2;
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, TARGET_W, TARGET_H);

        // WebP с fallback на JPEG
        let dataUrl = canvas.toDataURL('image/webp', 0.82);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        }
        const base64 = dataUrl.split(',')[1];
        resolve({ base64, preview: dataUrl, width: TARGET_W, height: TARGET_H, mime: dataUrl.match(/data:(.*?);/)[1] });
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function showPreview(prefix, filename, w, h, preview) {
  const el = document.getElementById(prefix + '-preview');
  el.innerHTML = `
    <div class="upload-preview">
      <img src="${preview}" alt="preview">
      <div class="info">
        <strong>${esc(filename)}</strong>
        Сжато до ${w}×${h} · WebP
      </div>
      <button onclick="removeCover('${prefix}')" title="Убрать">×</button>
    </div>
  `;
}

function removeCover(prefix) {
  uploadState[prefix] = null;
  document.getElementById(prefix + '-preview').innerHTML = '';
  document.getElementById(prefix + '-file').value = '';
}

/**
 * Загружает обложку в репозиторий. Возвращает путь вида covers/xxx.webp
 */
async function uploadCoverToRepo(prefix, id) {
  const state = uploadState[prefix];
  if (!state) return null;
  if (!ghSettings.user || !ghSettings.token) {
    throw new Error('Сначала настрой GitHub в разделе выше');
  }
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const ext = state.mime === 'image/webp' ? 'webp' : 'jpg';
  const path = `covers/${safeId}.${ext}`;
  const progress = document.getElementById(prefix + '-progress');
  progress.classList.add('active');
  const bar = progress.querySelector('.bar');
  bar.style.width = '30%';
  try {
    await ghPutBinary(path, state.base64, `Upload cover: ${path}`);
    bar.style.width = '100%';
    setTimeout(() => { progress.classList.remove('active'); bar.style.width = '0%'; }, 600);
    return path;
  } catch (e) {
    progress.classList.remove('active'); bar.style.width = '0%';
    throw e;
  }
}

/* ============ ACTIONS ============ */
async function addGame() {
  const id = document.getElementById('g-id').value.trim();
  const title = document.getElementById('g-title').value.trim();
  if (!id || !title) return showStatus('Заполни ID и название', 'error');
  if (games.some(g => g.id === id)) return showStatus('ID уже существует', 'error');

  let coverPath = '';
  try {
    if (uploadState.g) coverPath = await uploadCoverToRepo('g', id);
  } catch (e) { return showStatus('Ошибка загрузки обложки: ' + e.message, 'error'); }

  const game = {
    id, title,
    cover: coverPath,
    year: num('g-year'),
    platform: document.getElementById('g-platform').value.trim(),
    genre: document.getElementById('g-genre').value.split(',').map(s => s.trim()).filter(Boolean),
    developer: document.getElementById('g-developer').value.trim(),
    publisher: document.getElementById('g-publisher').value.trim(),
    myRating: num('g-rating'),
    myComment: document.getElementById('g-comment').value.trim(),
    description: document.getElementById('g-desc').value.trim(),
    externalRatings: cleanExt({ metacritic: num('g-mc'), steam: num('g-steam'), openCritic: num('g-oc') }),
  };

  games.push(game);
  try {
    await ghPut('data/games.json', games, `Add game: ${title}`);
    showStatus(`Игра «${title}» добавлена`, 'success');
    resetGameForm();
    renderLists();
  } catch (e) { games.pop(); showStatus('Ошибка: ' + e.message, 'error'); }
}

function resetGameForm() {
  clearForm(['g-title','g-id','g-year','g-platform','g-genre','g-developer','g-publisher','g-rating','g-desc','g-comment','g-mc','g-steam','g-oc']);
  removeCover('g');
}

async function deleteGame(id) {
  if (!confirm(`Удалить «${id}»?`)) return;
  const backup = [...games];
  games = games.filter(g => g.id !== id);
  try {
    await ghPut('data/games.json', games, `Delete game: ${id}`);
    showStatus('Удалено', 'success'); renderLists();
  } catch (e) { games = backup; showStatus('Ошибка: ' + e.message, 'error'); }
}

async function addMovie() {
  const id = document.getElementById('m-id').value.trim();
  const title = document.getElementById('m-title').value.trim();
  if (!id || !title) return showStatus('Заполни ID и название', 'error');
  if (movies.some(m => m.id === id)) return showStatus('ID уже существует', 'error');

  let coverPath = '';
  try {
    if (uploadState.m) coverPath = await uploadCoverToRepo('m', id);
  } catch (e) { return showStatus('Ошибка загрузки обложки: ' + e.message, 'error'); }

  const ext = {};
  const imdb = num('m-imdb'), rtC = num('m-rt-c'), rtA = num('m-rt-a'), mc = num('m-mc');
  if (imdb !== undefined) ext.imdb = imdb;
  if (rtC !== undefined || rtA !== undefined) {
    ext.rottenTomatoes = {};
    if (rtC !== undefined) ext.rottenTomatoes.critics = rtC;
    if (rtA !== undefined) ext.rottenTomatoes.audience = rtA;
  }
  if (mc !== undefined) ext.metacritic = mc;

  const movie = {
    id, title,
    type: document.getElementById('m-type').value,
    cover: coverPath,
    year: num('m-year'),
    director: document.getElementById('m-director').value.trim(),
    budget: document.getElementById('m-budget').value.trim(),
    boxOffice: document.getElementById('m-boxoffice').value.trim(),
    runtime: num('m-runtime'),
    distributor: document.getElementById('m-distributor').value.trim(),
    myRating: num('m-rating'),
    myComment: document.getElementById('m-comment').value.trim(),
    description: document.getElementById('m-desc').value.trim(),
    externalRatings: ext,
  };

  movies.push(movie);
  try {
    await ghPut('data/movies.json', movies, `Add movie: ${title}`);
    showStatus(`«${title}» добавлен`, 'success');
    resetMovieForm();
    renderLists();
  } catch (e) { movies.pop(); showStatus('Ошибка: ' + e.message, 'error'); }
}

function resetMovieForm() {
  clearForm(['m-title','m-id','m-year','m-director','m-budget','m-boxoffice','m-runtime','m-distributor','m-rating','m-desc','m-comment','m-imdb','m-rt-c','m-rt-a','m-mc']);
  removeCover('m');
}

async function deleteMovie(id) {
  if (!confirm(`Удалить «${id}»?`)) return;
  const backup = [...movies];
  movies = movies.filter(m => m.id !== id);
  try {
    await ghPut('data/movies.json', movies, `Delete movie: ${id}`);
    showStatus('Удалено', 'success'); renderLists();
  } catch (e) { movies = backup; showStatus('Ошибка: ' + e.message, 'error'); }
}

async function addSocial() {
  const name = document.getElementById('s-name').value.trim();
  const url = document.getElementById('s-url').value.trim();
  if (!name || !url) return showStatus('Нужны название и URL', 'error');
  const s = {
    name,
    handle: document.getElementById('s-handle').value.trim(),
    url,
    icon: document.getElementById('s-icon').value.trim() || 'fa-solid fa-link',
    color: document.getElementById('s-color').value.trim() || '#ffffff',
  };
  socials.push(s);
  try {
    await ghPut('data/socials.json', socials, `Add social: ${name}`);
    showStatus(`«${name}» добавлен`, 'success');
    clearForm(['s-name','s-handle','s-url','s-icon','s-color']);
    renderLists();
  } catch (e) { socials.pop(); showStatus('Ошибка: ' + e.message, 'error'); }
}

async function deleteSocial(idx) {
  if (!confirm('Удалить?')) return;
  const backup = [...socials];
  socials.splice(idx, 1);
  try {
    await ghPut('data/socials.json', socials, `Delete social`);
    showStatus('Удалено', 'success'); renderLists();
  } catch (e) { socials = backup; showStatus('Ошибка: ' + e.message, 'error'); }
}

function fillAbout() {
  document.getElementById('a-name').value = about.name || '';
  document.getElementById('a-bio').value = about.bio || '';
  document.getElementById('a-facts').value = (about.facts || []).join('\n');
  document.getElementById('a-games-desc').value = about.gamesDescription || '';
  document.getElementById('a-movies-desc').value = about.moviesDescription || '';
}

async function saveAbout() {
  const newAbout = {
    name: document.getElementById('a-name').value.trim(),
    bio: document.getElementById('a-bio').value.trim(),
    facts: document.getElementById('a-facts').value.split('\n').map(s => s.trim()).filter(Boolean),
    gamesDescription: document.getElementById('a-games-desc').value.trim(),
    moviesDescription: document.getElementById('a-movies-desc').value.trim(),
  };
  try {
    await ghPut('data/about.json', newAbout, 'Update about');
    about = newAbout; showStatus('Сохранено', 'success');
  } catch (e) { showStatus('Ошибка: ' + e.message, 'error'); }
}

/* ============ RENDER ============ */
function renderLists() {
  document.getElementById('games-list').innerHTML = games.map(g => `
    <div class="item-row">
      <span><strong>${esc(g.title)}</strong> (${g.year || '—'})${g.cover ? ' · 🖼' : ''}</span>
      <div class="actions">
        <button class="del" onclick="deleteGame('${g.id}')">Удалить</button>
      </div>
    </div>`).join('') || '<p style="color:var(--text-muted); font-size:0.85rem;">Игр пока нет</p>';

  document.getElementById('movies-list').innerHTML = movies.map(m => `
    <div class="item-row">
      <span><strong>${esc(m.title)}</strong> (${m.year || '—'}) · ${m.type === 'series' ? 'Сериал' : 'Фильм'}${m.cover ? ' · 🖼' : ''}</span>
      <div class="actions">
        <button class="del" onclick="deleteMovie('${m.id}')">Удалить</button>
      </div>
    </div>`).join('') || '<p style="color:var(--text-muted); font-size:0.85rem;">Фильмов пока нет</p>';

  document.getElementById('socials-list').innerHTML = socials.map((s, i) => `
    <div class="item-row">
      <span><strong>${esc(s.name)}</strong> · ${esc(s.url)}</span>
      <div class="actions">
        <button class="del" onclick="deleteSocial(${i})">Удалить</button>
      </div>
    </div>`).join('') || '<p style="color:var(--text-muted); font-size:0.85rem;">Соцсетей пока нет</p>';
}

/* ============ UTILS ============ */
function num(id) {
  const v = document.getElementById(id).value.trim();
  return v === '' ? undefined : Number(v);
}
function cleanExt(obj) {
  const out = {};
  Object.entries(obj).forEach(([k, v]) => { if (v !== undefined) out[k] = v; });
  return out;
}
function clearForm(ids) { ids.forEach(id => document.getElementById(id).value = ''); }
function showStatus(msg, type) {
  const el = document.getElementById('status');
  el.textContent = msg; el.className = 'status ' + type;
  clearTimeout(el._t); el._t = setTimeout(() => el.className = 'status', 6000);
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  }[c]));
}

/* ============ BOOT ============ */
document.addEventListener('DOMContentLoaded', () => {
  if (isAuthenticated()) showApp();
  document.getElementById('login-password').addEventListener('keydown', e => {
    if (e.key === 'Enter') tryLogin();
  });
});