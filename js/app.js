let games = [], movies = [], socials = [], about = {};
let currentMovieFilter = 'all';
let currentMovieSort = 'year-desc';
let currentGameSort = 'rating-desc';
let gamesSearch = '';
let moviesSearch = '';

/* ===== ТЕМА ===== */
function initTheme() {
  const btn = document.getElementById('theme-toggle');
  const updateIcon = () => {
    const theme = document.documentElement.getAttribute('data-theme');
    btn.innerHTML = theme === 'dark'
      ? '<i class="fa-solid fa-moon"></i>'
      : '<i class="fa-solid fa-sun"></i>';
  };
  updateIcon();
  btn.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('theme', next);
    updateIcon();
  });
}

/* ===== ЗАГРУЗКА ===== */
function showSkeletons() {
  ['games-grid', 'movies-grid'].forEach(id => {
    const el = document.getElementById(id);
    el.innerHTML = Array(10).fill('<div class="skeleton"></div>').join('');
  });
}

async function loadData() {
  showSkeletons();

  const fetchJson = async (url, fallback) => {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      console.warn(`Не удалось загрузить ${url}:`, e);
      return fallback;
    }
  };

  const [g, m, a, s] = await Promise.all([
    fetchJson('data/games.json', null),
    fetchJson('data/movies.json', null),
    fetchJson('data/about.json', null),
    fetchJson('data/socials.json', null),
  ]);

  // Если хоть один из основных файлов не загрузился — покажем баннер
  const failed = [];
  if (g === null) failed.push('games.json');
  if (m === null) failed.push('movies.json');
  if (a === null) failed.push('about.json');
  if (s === null) failed.push('socials.json');

  if (failed.length) {
    showLoadErrorBanner(failed);
  }

  games = g || [];
  movies = m || [];
  about = a || {};
  socials = s || [];

  renderAbout();
  renderDescriptions();
  renderGames();
  renderMovies();
  renderSocials();
}

function switchTab(tab) {
  const btn = document.querySelector(`.nav-item[data-tab="${tab}"]`);
  if (!btn) return;
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('tab-' + tab)?.classList.add('active');

  const titles = { about: 'Обо мне', games: 'Игры', movies: 'Фильмы и сериалы', socials: 'Соцсети' };
  document.getElementById('page-title').textContent = titles[tab] || '';
}

function showLoadErrorBanner(files) {
  // Создаём баннер один раз
  if (document.getElementById('load-error-banner')) return;

  const banner = document.createElement('div');
  banner.id = 'load-error-banner';
  banner.innerHTML = `
    <div style="
      position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%);
      background: var(--bg-elev); border: 1px solid var(--danger, #e5484d);
      color: var(--text); padding: 14px 18px; border-radius: 12px;
      box-shadow: var(--shadow, 0 12px 28px rgba(0,0,0,0.5));
      display: flex; align-items: center; gap: 12px; z-index: 1000;
      font-size: 0.86rem; max-width: 90vw;
      animation: slideUp 0.35s cubic-bezier(.2,.7,.3,1);
    ">
      <i class="fa-solid fa-triangle-exclamation" style="color: var(--danger, #e5484d); font-size: 1.1rem;"></i>
      <div style="flex:1;">
        <strong style="display:block;">Не удалось загрузить данные</strong>
        <span style="color: var(--text-muted); font-size: 0.8rem;">
          ${files.join(', ')} — проверьте подключение или обновите страницу
        </span>
      </div>
      <button onclick="this.parentElement.parentElement.remove(); location.reload();"
        style="
          background: transparent; border: 1px solid var(--border);
          color: var(--text); padding: 6px 12px; border-radius: 8px;
          cursor: pointer; font-size: 0.8rem;
        ">Обновить</button>
      <button onclick="this.parentElement.parentElement.remove();"
        style="
          background: transparent; border: none; color: var(--text-muted);
          cursor: pointer; font-size: 1.1rem; padding: 4px;
        ">×</button>
    </div>
  `;
  document.body.appendChild(banner);
}

// Анимация для баннера — добавь в CSS или сюда
const style = document.createElement('style');
style.textContent = `
  @keyframes slideUp {
    from { opacity: 0; transform: translateX(-50%) translateY(20px); }
    to { opacity: 1; transform: translateX(-50%) translateY(0); }
  }
`;
document.head.appendChild(style);

function renderAbout() {
  document.getElementById('about-name').textContent = about.name || 'Имя не задано';
  document.getElementById('about-bio').textContent = about.bio || '';
  document.getElementById('about-facts').innerHTML =
    (about.facts || []).map(f => `<li>${esc(f)}</li>`).join('');
}

function renderDescriptions() {
  document.getElementById('games-description').textContent =
    about.gamesDescription ||
    'Здесь собраны игры, которые я прошёл. Нажми на любую карточку, чтобы увидеть мою оценку, комментарий и рейтинги.';
  document.getElementById('movies-description').textContent =
    about.moviesDescription ||
    'Фильмы и сериалы, которые я посмотрел. Нажми на карточку, чтобы открыть подробности: режиссёр, бюджет, прокатчик и внешние рейтинги.';
}

/* ===== КАРТОЧКА ===== */
function createCard(item, type, index = 0) {
  const card = document.createElement('article');
  card.className = 'card';
  card.style.animationDelay = `${Math.min(index * 35, 500)}ms`;

  const cover = item.cover ? `${item.cover}?v=${Date.now()}` : placeholder(item.title);
  const badge = type === 'movie'
    ? `<span class="card-type">${item.type === 'series' ? 'Сериал' : 'Фильм'}</span>`
    : '';

  card.innerHTML = `
    <img src="${escAttr(cover)}" alt="${escAttr(item.title)}" loading="lazy"
         onerror="this.src='${placeholder(item.title)}'">
    ${badge}
    <span class="card-rating">★ ${item.myRating || '—'}</span>
    <div class="card-overlay">
      <h3>${esc(item.title)}</h3>
      <div class="meta"><span>${item.year || ''}</span></div>
    </div>
  `;
  card.addEventListener('click', () => openModal(item, type));
  return card;
}

function placeholder(title) {
  return `https://placehold.co/300x450/1a1e25/8b93a1?text=${encodeURIComponent((title || 'No cover').slice(0, 20))}`;
}

/* ===== ИГРЫ ===== */
function renderGames() {
  const grid = document.getElementById('games-grid');
  grid.innerHTML = '';
  let list = [...games];

  if (gamesSearch) {
    const q = gamesSearch.toLowerCase();
    list = list.filter(g =>
      g.title.toLowerCase().includes(q) ||
      (g.platform || '').toLowerCase().includes(q) ||
      (Array.isArray(g.genre) ? g.genre.join(' ') : (g.genre || '')).toLowerCase().includes(q)
    );
  }

  const sorters = {
    'year-desc': (a, b) => (b.year || 0) - (a.year || 0),
    'year-asc': (a, b) => (a.year || 0) - (b.year || 0),
    'rating-desc': (a, b) => (b.myRating || 0) - (a.myRating || 0),
    'title': (a, b) => a.title.localeCompare(b.title, 'ru'),
  };
  list.sort(sorters[currentGameSort]);

  if (!list.length) {
    grid.innerHTML = `<div class="empty">${gamesSearch ? 'Ничего не найдено по запросу «' + esc(gamesSearch) + '»' : 'Игр пока нет'}</div>`;
    return;
  }
  list.forEach((g, i) => grid.appendChild(createCard(g, 'game', i)));
}

/* ===== ФИЛЬМЫ ===== */
function renderMovies() {
  const grid = document.getElementById('movies-grid');
  grid.innerHTML = '';
  let list = movies.filter(m => currentMovieFilter === 'all' ? true : m.type === currentMovieFilter);

  if (moviesSearch) {
    const q = moviesSearch.toLowerCase();
    list = list.filter(m =>
      m.title.toLowerCase().includes(q) ||
      (m.director || '').toLowerCase().includes(q)
    );
  }

  const sorters = {
    'year-desc': (a, b) => (b.year || 0) - (a.year || 0),
    'year-asc': (a, b) => (a.year || 0) - (b.year || 0),
    'rating-desc': (a, b) => (b.myRating || 0) - (a.myRating || 0),
    'title': (a, b) => a.title.localeCompare(b.title, 'ru'),
  };
  list.sort(sorters[currentMovieSort]);

  if (!list.length) {
    grid.innerHTML = `<div class="empty">${moviesSearch ? 'Ничего не найдено по запросу «' + esc(moviesSearch) + '»' : 'Фильмов пока нет'}</div>`;
    return;
  }
  list.forEach((m, i) => grid.appendChild(createCard(m, 'movie', i)));
}

/* ===== СОЦСЕТИ ===== */
function renderSocials() {
  const grid = document.getElementById('socials-grid');
  if (!socials.length) { grid.innerHTML = '<div class="empty">Соцсети не добавлены</div>'; return; }
  grid.innerHTML = socials.map((s, i) => `
    <a class="social-card" href="${escAttr(s.url)}" target="_blank" rel="noopener" style="animation-delay:${i * 50}ms">
      <div class="social-icon" style="color:${escAttr(s.color || '#fff')}">
        <i class="${escAttr(s.icon || 'fa-solid fa-link')}"></i>
      </div>
      <div class="social-info">
        <span class="name">${esc(s.name)}</span>
        <span class="handle">${esc(s.handle || '')}</span>
      </div>
    </a>
  `).join('');
}

/* ===== МОДАЛКА ===== */
function openModal(item, type) {
  const body = document.getElementById('modal-body');
  const cover = item.cover ? `${item.cover}?v=${Date.now()}` : placeholder(item.title);
  const ext = item.externalRatings || {};
  const boxes = [];
  if (ext.imdb) boxes.push({ source: 'IMDb', score: ext.imdb });
  if (ext.metacritic) boxes.push({ source: 'Metacritic', score: ext.metacritic });
  if (ext.rottenTomatoes) {
    if (ext.rottenTomatoes.critics) boxes.push({ source: 'RT Critics', score: ext.rottenTomatoes.critics + '%' });
    if (ext.rottenTomatoes.audience) boxes.push({ source: 'RT Audience', score: ext.rottenTomatoes.audience + '%' });
  }
  if (ext.openCritic) boxes.push({ source: 'OpenCritic', score: ext.openCritic });
  if (ext.steam) boxes.push({ source: 'Steam', score: ext.steam + '%' });

  let extra = '';
  if (type === 'movie') {
    const fields = [
      ['Тип', item.type === 'series' ? 'Сериал' : 'Фильм'],
      ['Режиссёр', item.director],
      ['Бюджет', item.budget],
      ['Сборы', item.boxOffice],
      ['Длительность', item.runtime ? `${item.runtime} мин` : ''],
      ['Прокатчик', item.distributor],
    ];
    extra = fields.filter(([, v]) => v).map(([k, v]) =>
      `<p><span class="label">${k}:</span> <span class="value">${esc(String(v))}</span></p>`
    ).join('');
  } else {
    const fields = [
      ['Разработчик', item.developer],
      ['Издатель', item.publisher],
      ['Платформа', item.platform],
      ['Жанр', Array.isArray(item.genre) ? item.genre.join(', ') : item.genre],
    ];
    extra = fields.filter(([, v]) => v).map(([k, v]) =>
      `<p><span class="label">${k}:</span> <span class="value">${esc(String(v))}</span></p>`
    ).join('');
  }

  body.innerHTML = `
    <div class="modal-hero">
      <img src="${escAttr(cover)}" alt="${escAttr(item.title)}"
           onerror="this.src='${placeholder(item.title)}'">
      <div class="modal-hero-info">
        <h2>${esc(item.title)}</h2>
        <div class="subtitle">${item.year || ''}</div>
        ${extra}
      </div>
    </div>
    ${item.description ? `<p>${esc(item.description)}</p>` : ''}
    <div class="my-rating"><strong>Моя оценка:</strong> ★ ${item.myRating || '—'}/10</div>
    ${item.myComment ? `<div class="my-comment">«${esc(item.myComment)}»</div>` : ''}
    ${boxes.length ? `
      <h3 style="margin-top:20px;margin-bottom:10px;font-size:1rem;">Внешние рейтинги</h3>
      <div class="ratings-grid">
        ${boxes.map(b => `
          <div class="rating-box">
            <div class="source">${esc(b.source)}</div>
            <div class="score">${esc(String(b.score))}</div>
          </div>`).join('')}
      </div>` : ''}
  `;
  document.getElementById('modal').classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  document.getElementById('modal').classList.remove('open');
  document.body.style.overflow = '';
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  }[c]));
}
const escAttr = esc;

/* ===== BOOT ===== */
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  loadData();

  // Хеш → вкладка
  function applyHash() {
    const hash = location.hash.replace('#', '');
    if (['about', 'games', 'movies', 'socials'].includes(hash)) {
      switchTab(hash);
    }
  }
  applyHash();
  window.addEventListener('hashchange', applyHash);

  // Если пришли с 404-страницы с ?q=...
  const urlParams = new URLSearchParams(location.search);
  const initialQuery = urlParams.get('q');
  if (initialQuery) {
    // Ищем по всем вкладкам — переключаем на игры, если там есть совпадения,
    // иначе на фильмы
    const q = initialQuery.toLowerCase();
    const gameMatches = games.some(g => g.title.toLowerCase().includes(q));
    const movieMatches = movies.some(m => m.title.toLowerCase().includes(q));

    if (gameMatches || !movieMatches) {
      // Переключаем на игры
      document.querySelector('.nav-item[data-tab="games"]')?.click();
      gamesSearch = initialQuery;
      const input = document.getElementById('games-search');
      if (input) { input.value = initialQuery; }
      document.getElementById('games-search-clear')?.classList.add('visible');
      renderGames();
    } else {
      document.querySelector('.nav-item[data-tab="movies"]')?.click();
      moviesSearch = initialQuery;
      const input = document.getElementById('movies-search');
      if (input) { input.value = initialQuery; }
      document.getElementById('movies-search-clear')?.classList.add('visible');
      renderMovies();
    }
  }

  const titles = { about: 'Обо мне', games: 'Игры', movies: 'Фильмы и сериалы', socials: 'Соцсети' };
  document.querySelectorAll('.nav-item[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      switchTab(tab);
      history.replaceState(null, '', '#' + tab);
    });
  });

  // Фильтры фильмов
  document.querySelectorAll('.filter[data-type]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter[data-type]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentMovieFilter = btn.dataset.type;
      renderMovies();
    });
  });

  // Сортировка игр (кнопки-фильтры)
  document.querySelectorAll('.filter[data-game-sort]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter[data-game-sort]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentGameSort = btn.dataset.gameSort;
      renderGames();
    });
  });

  // Сортировка фильмов (select)
  document.getElementById('sort-select').addEventListener('change', e => {
    currentMovieSort = e.target.value;
    renderMovies();
  });

  // Поиск по играм
  const gamesSearchInput = document.getElementById('games-search');
  const gamesSearchClear = document.getElementById('games-search-clear');
  gamesSearchInput.addEventListener('input', e => {
    gamesSearch = e.target.value.trim();
    gamesSearchClear.classList.toggle('visible', gamesSearch.length > 0);
    renderGames();
  });
  gamesSearchClear.addEventListener('click', () => {
    gamesSearch = '';
    gamesSearchInput.value = '';
    gamesSearchClear.classList.remove('visible');
    renderGames();
    gamesSearchInput.focus();
  });

  // Поиск по фильмам
  const moviesSearchInput = document.getElementById('movies-search');
  const moviesSearchClear = document.getElementById('movies-search-clear');
  moviesSearchInput.addEventListener('input', e => {
    moviesSearch = e.target.value.trim();
    moviesSearchClear.classList.toggle('visible', moviesSearch.length > 0);
    renderMovies();
  });
  moviesSearchClear.addEventListener('click', () => {
    moviesSearch = '';
    moviesSearchInput.value = '';
    moviesSearchClear.classList.remove('visible');
    renderMovies();
    moviesSearchInput.focus();
  });

  // Модалка
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal').addEventListener('click', e => {
    if (e.target.id === 'modal') closeModal();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
});