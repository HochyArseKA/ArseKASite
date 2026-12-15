const STORAGE_KEY = 'gh_settings';
const API = 'https://api.github.com';

let ghSettings = {};
let games = [];
let movies = [];
let about = {};
let shaCache = {}; // path -> sha

// ---- Инициализация ----
document.addEventListener('DOMContentLoaded', async () => {
  loadSettings();
  await loadAllData();
});

function loadSettings() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    ghSettings = JSON.parse(saved);
    document.getElementById('gh-user').value = ghSettings.user || '';
    document.getElementById('gh-repo').value = ghSettings.repo || '';
    document.getElementById('gh-branch').value = ghSettings.branch || 'main';
    document.getElementById('gh-token').value = ghSettings.token || '';
  }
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
}

// ---- GitHub API ----
async function ghGet(path) {
  const url = `${API}/repos/${ghSettings.user}/${ghSettings.repo}/contents/${path}?ref=${ghSettings.branch}`;
  const res = await fetch(url, {
    headers: { Authorization: `token ${ghSettings.token}` },
  });
  if (!res.ok) throw new Error(`GET ${path}: ${res.status}`);
  const data = await res.json();
  shaCache[path] = data.sha;
  return JSON.parse(decodeBase64(data.content));
}

async function ghPut(path, content, message) {
  const body = {
    message,
    content: encodeBase64(JSON.stringify(content, null, 2)),
    branch: ghSettings.branch,
  };
  if (shaCache[path]) body.sha = shaCache[path];

  const url = `${API}/repos/${ghSettings.user}/${ghSettings.repo}/contents/${path}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `token ${ghSettings.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`PUT ${path}: ${res.status} ${err}`);
  }
  const data = await res.json();
  shaCache[path] = data.content.sha;
}

function encodeBase64(str) {
  return btoa(unescape(encodeURIComponent(str)));
}
function decodeBase64(str) {
  return decodeURIComponent(escape(atob(str.replace(/\s/g, ''))));
}

// ---- Загрузка данных ----
async function loadAllData() {
  if (!ghSettings.user || !ghSettings.token) {
    games = [];
    movies = [];
    about = {};
    renderLists();
    return;
  }
  try {
    games = await ghGet('data/games.json').catch(() => []);
    movies = await ghGet('data/movies.json').catch(() => []);
    about = await ghGet('data/about.json').catch(() => ({}));
    renderLists();
    fillAboutForm();
  } catch (e) {
    showStatus('Ошибка загрузки: ' + e.message, 'error');
  }
}

// ---- Игры ----
async function addGame() {
  const id = document.getElementById('g-id').value.trim();
  const title = document.getElementById('g-title').value.trim();
  if (!id || !title) return showStatus('Заполни ID и название', 'error');
  if (games.some(g => g.id === id)) return showStatus('Игра с таким ID уже есть', 'error');

  const game = {
    id,
    title,
    cover: document.getElementById('g-cover').value.trim() || '',
    year: numOrUndef('g-year'),
    platform: document.getElementById('g-platform').value.trim(),
    genre: document.getElementById('g-genre').value.split(',').map(s => s.trim()).filter(Boolean),
    myRating: numOrUndef('g-rating'),
    myComment: document.getElementById('g-comment').value.trim(),
    description: document.getElementById('g-desc').value.trim(),
    externalRatings: {
      metacritic: numOrUndef('g-mc'),
      steam: numOrUndef('g-steam'),
      openCritic: numOrUndef('g-oc'),
    },
  };
  // Убираем пустые
  Object.keys(game.externalRatings).forEach(k => {
    if (game.externalRatings[k] === undefined) delete game.externalRatings[k];
  });

  games.push(game);
  try {
    await ghPut('data/games.json', games, `Add game: ${title}`);
    showStatus(`Игра «${title}» добавлена. Сайт обновится через ~1 мин.`, 'success');
    clearForm(['g-title','g-id','g-year','g-platform','g-genre','g-rating','g-cover','g-desc','g-comment','g-mc','g-steam','g-oc']);
    renderLists();
  } catch (e) {
    games.pop();
    showStatus('Ошибка: ' + e.message, 'error');
  }
}

async function deleteGame(id) {
  if (!confirm(`Удалить игру «${id}»?`)) return;
  const backup = [...games];
  games = games.filter(g => g.id !== id);
  try {
    await ghPut('data/games.json', games, `Delete game: ${id}`);
    showStatus(`Игра «${id}» удалена`, 'success');
    renderLists();
  } catch (e) {
    games = backup;
    showStatus('Ошибка: ' + e.message, 'error');
  }
}

// ---- Фильмы ----
async function addMovie() {
  const id = document.getElementById('m-id').value.trim();
  const title = document.getElementById('m-title').value.trim();
  if (!id || !title) return showStatus('Заполни ID и название', 'error');
  if (movies.some(m => m.id === id)) return showStatus('Фильм с таким ID уже есть', 'error');

  const ext = {};
  const imdb = numOrUndef('m-imdb');
  const rtC = numOrUndef('m-rt-c');
  const rtA = numOrUndef('m-rt-a');
  const mc = numOrUndef('m-mc');
  if (imdb !== undefined) ext.imdb = imdb;
  if (rtC !== undefined || rtA !== undefined) {
    ext.rottenTomatoes = {};
    if (rtC !== undefined) ext.rottenTomatoes.critics = rtC;
    if (rtA !== undefined) ext.rottenTomatoes.audience = rtA;
  }
  if (mc !== undefined) ext.metacritic = mc;

  const movie = {
    id,
    title,
    type: document.getElementById('m-type').value,
    cover: document.getElementById('m-cover').value.trim() || '',
    year: numOrUndef('m-year'),
    director: document.getElementById('m-director').value.trim(),
    budget: document.getElementById('m-budget').value.trim(),
    distributor: document.getElementById('m-distributor').value.trim(),
    myRating: numOrUndef('m-rating'),
    myComment: document.getElementById('m-comment').value.trim(),
    description: document.getElementById('m-desc').value.trim(),
    externalRatings: ext,
  };

  movies.push(movie);
  try {
    await ghPut('data/movies.json', movies, `Add movie: ${title}`);
    showStatus(`«${title}» добавлен. Сайт обновится через ~1 мин.`, 'success');
    clearForm(['m-title','m-id','m-year','m-director','m-budget','m-distributor','m-rating','m-cover','m-desc','m-comment','m-imdb','m-rt-c','m-rt-a','m-mc']);
    renderLists();
  } catch (e) {
    movies.pop();
    showStatus('Ошибка: ' + e.message, 'error');
  }
}

async function deleteMovie(id) {
  if (!confirm(`Удалить «${id}»?`)) return;
  const backup = [...movies];
  movies = movies.filter(m => m.id !== id);
  try {
    await ghPut('data/movies.json', movies, `Delete movie: ${id}`);
    showStatus(`«${id}» удалён`, 'success');
    renderLists();
  } catch (e) {
    movies = backup;
    showStatus('Ошибка: ' + e.message, 'error');
  }
}

// ---- О себе ----
function fillAboutForm() {
  document.getElementById('a-name').value = about.name || '';
  document.getElementById('a-bio').value = about.bio || '';
  document.getElementById('a-facts').value = (about.facts || []).join('\n');
}

async function saveAbout() {
  const newAbout = {
    name: document.getElementById('a-name').value.trim(),
    bio: document.getElementById('a-bio').value.trim(),
    facts: document.getElementById('a-facts').value.split('\n').map(s => s.trim()).filter(Boolean),
  };
  try {
    await ghPut('data/about.json', newAbout, 'Update about');
    about = newAbout;
    showStatus('О себе сохранено', 'success');
  } catch (e) {
    showStatus('Ошибка: ' + e.message, 'error');
  }
}

// ---- Рендер списков ----
function renderLists() {
  const gList = document.getElementById('games-list');
  gList.innerHTML = games.map(g => `
    <div class="item-row">
      <span><strong>${escapeHtml(g.title)}</strong> (${g.year || '—'})</span>
      <div class="actions">
        <button onclick="deleteGame('${g.id}')">Удалить</button>
      </div>
    </div>
  `).join('') || '<p style="color:var(--muted);">Игр пока нет</p>';

  const mList = document.getElementById('movies-list');
  mList.innerHTML = movies.map(m => `
    <div class="item-row">
      <span><strong>${escapeHtml(m.title)}</strong> (${m.year || '—'}) [${m.type === 'series' ? 'сериал' : 'фильм'}]</span>
      <div class="actions">
        <button onclick="deleteMovie('${m.id}')">Удалить</button>
      </div>
    </div>
  `).join('') || '<p style="color:var(--muted);">Фильмов пока нет</p>';
}

// ---- Утилиты ----
function numOrUndef(id) {
  const v = document.getElementById(id).value.trim();
  return v === '' ? undefined : Number(v);
}

function clearForm(ids) {
  ids.forEach(id => document.getElementById(id).value = '');
}

function showStatus(msg, type = 'success') {
  const el = document.getElementById('status');
  el.textContent = msg;
  el.className = 'status ' + type;
  clearTimeout(el._timer);
  el._timer = setTimeout(() => { el.className = 'status'; }, 6000);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  }[c]));
}