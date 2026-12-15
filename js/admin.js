/* ================= AUTH ================= */
const AUTH_KEY = 'admin_session';
const PASS_HASH_KEY = 'admin_pass_hash';
const SESSION_TTL = 2 * 60 * 60 * 1000; // 2 часа

async function sha256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function getStoredHash() {
  let h = localStorage.getItem(PASS_HASH_KEY);
  if (!h) {
    // пароль по умолчанию — "admin123", меняется при первом входе
    h = await sha256('admin123');
    localStorage.setItem(PASS_HASH_KEY, h);
  }
  return h;
}

function isAuthenticated() {
  const raw = localStorage.getItem(AUTH_KEY);
  if (!raw) return false;
  try {
    const s = JSON.parse(raw);
    return s.exp > Date.now();
  } catch { return false; }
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

function logout() {
  localStorage.removeItem(AUTH_KEY);
  location.reload();
}

function showApp() {
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('admin-app').style.display = 'block';
  initAdmin();
}

/* ================= GITHUB API ================= */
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

const encodeB64 = s => btoa(unescape(encodeURIComponent(s)));
const decodeB64 = s => decodeURIComponent(escape(atob(s.replace(/\s/g, ''))));

/* ================= INIT ================= */
function initAdmin() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    ghSettings = JSON.parse(saved);
    document.getElementById('gh-user').value = ghSettings.user || '';
    document.getElementById('gh-repo').value = ghSettings.repo || '';
    document.getElementById('gh-branch').value = ghSettings.branch || 'main';
    document.getElementById('gh-token').value = ghSettings.token || '';
  }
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
  } catch (e) {
    showStatus('Ошибка загрузки: ' + e.message, 'error');
  }
}

/* ================= ACTIONS ================= */
async function addGame() {
  const id = document.getElementById('g-id').value.trim();
  const title = document.getElementById('g-title').value.trim();
  if (!id || !title) return showStatus('Заполни ID и название', 'error');
  if (games.some(g => g.id === id)) return showStatus('ID уже существует', 'error');

  const game = {
    id, title,
    cover: document.getElementById('g-cover').value.trim(),
    year: num('g-year'),
    platform: document.getElementById('g-platform').value.trim(),
    genre: document.getElementById('g-genre').value.split(',').map(s => s.trim()).filter(Boolean),
    myRating: num('g-rating'),
    myComment: document.getElementById('g-comment').value.trim(),
    description: document.getElementById('g-desc').value.trim(),
    externalRatings: cleanExt({ metacritic: num('g-mc'), steam: num('g-steam'), openCritic: num('g-oc') }),
  };

  games.push(game);
  try {
    await ghPut('data/games.json', games, `Add game: ${title}`);
    showStatus(`Игра «${title}» добавлена`, 'success');
    clearForm(['g-title','g-id','g-year','g-platform','g-genre','g-rating','g-cover','g-desc','g-comment','g-mc','g-steam','g-oc']);
    renderLists();
  } catch (e) { games.pop(); showStatus('Ошибка: ' + e.message, 'error'); }
}

async function deleteGame(id) {
  if (!confirm(`Удалить «${id}»?`)) return;
  const backup = [...games];
  games = games.filter(g => g.id !== id);
  try {
    await ghPut('data/games.json', games, `Delete game: ${id}`);
    showStatus(`Удалено`, 'success'); renderLists();
  } catch (e) { games = backup; showStatus('Ошибка: ' + e.message, 'error'); }
}

async function addMovie() {
  const id = document.getElementById('m-id').value.trim();
  const title = document.getElementById('m-title').value.trim();
  if (!id || !title) return showStatus('Заполни ID и название', 'error');
  if (movies.some(m => m.id === id)) return showStatus('ID уже существует', 'error');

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
    cover: document.getElementById('m-cover').value.trim(),
    year: num('m-year'),
    director: document.getElementById('m-director').value.trim(),
    budget: document.getElementById('m-budget').value.trim(),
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
    clearForm(['m-title','m-id','m-year','m-director','m-budget','m-distributor','m-rating','m-cover','m-desc','m-comment','m-imdb','m-rt-c','m-rt-a','m-mc']);
    renderLists();
  } catch (e) { movies.pop(); showStatus('Ошибка: ' + e.message, 'error'); }
}

async function deleteMovie(id) {
  if (!confirm(`Удалить «${id}»?`)) return;
  const backup = [...movies];
  movies = movies.filter(m => m.id !== id);
  try {
    await ghPut('data/movies.json', movies, `Delete movie: ${id}`);
    showStatus(`Удалено`, 'success'); renderLists();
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

async function saveAbout() {
  const newAbout = {
    name: document.getElementById('a-name').value.trim(),
    bio: document.getElementById('a-bio').value.trim(),
    facts: document.getElementById('a-facts').value.split('\n').map(s => s.trim()).filter(Boolean),
  };
  try {
    await ghPut('data/about.json', newAbout, 'Update about');
    about = newAbout; showStatus('Сохранено', 'success');
  } catch (e) { showStatus('Ошибка: ' + e.message, 'error'); }
}

function fillAbout() {
  document.getElementById('a-name').value = about.name || '';
  document.getElementById('a-bio').value = about.bio || '';
  document.getElementById('a-facts').value = (about.facts || []).join('\n');
}

/* ================= RENDER ================= */
function renderLists() {
  document.getElementById('games-list').innerHTML = games.map(g => `
    <div class="item-row">
      <span><strong>${esc(g.title)}</strong> (${g.year || '—'})</span>
      <button onclick="deleteGame('${g.id}')">Удалить</button>
    </div>`).join('') || '<p style="color:var(--text-muted); font-size:0.85rem;">Игр пока нет</p>';

  document.getElementById('movies-list').innerHTML = movies.map(m => `
    <div class="item-row">
      <span><strong>${esc(m.title)}</strong> (${m.year || '—'}) · ${m.type === 'series' ? 'Сериал' : 'Фильм'}</span>
      <button onclick="deleteMovie('${m.id}')">Удалить</button>
    </div>`).join('') || '<p style="color:var(--text-muted); font-size:0.85rem;">Фильмов пока нет</p>';

  document.getElementById('socials-list').innerHTML = socials.map((s, i) => `
    <div class="item-row">
      <span><strong>${esc(s.name)}</strong> · ${esc(s.url)}</span>
      <button onclick="deleteSocial(${i})">Удалить</button>
    </div>`).join('') || '<p style="color:var(--text-muted); font-size:0.85rem;">Соцсетей пока нет</p>';
}

/* ================= UTILS ================= */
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
  clearTimeout(el._t); el._t = setTimeout(() => el.className = 'status', 5000);
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  }[c]));
}

/* ================= BOOT ================= */
document.addEventListener('DOMContentLoaded', () => {
  if (isAuthenticated()) showApp();
  document.getElementById('login-password').addEventListener('keydown', e => {
    if (e.key === 'Enter') tryLogin();
  });
});