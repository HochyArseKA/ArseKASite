// Состояние
let games = [];
let movies = [];
let currentMovieFilter = 'all';
let currentSort = 'year-desc';

// Загрузка данных
async function loadData() {
  const [gamesRes, moviesRes, aboutRes] = await Promise.all([
    fetch('data/games.json').catch(() => null),
    fetch('data/movies.json').catch(() => null),
    fetch('data/about.json').catch(() => null),
  ]);

  games = gamesRes?.ok ? await gamesRes.json() : [];
  movies = moviesRes?.ok ? await moviesRes.json() : [];
  const about = aboutRes?.ok ? await aboutRes.json() : {};

  renderAbout(about);
  renderGames();
  renderMovies();
}

// О себе
function renderAbout(about) {
  document.getElementById('site-title').textContent = about.name || 'Обо мне';
  document.getElementById('about-name').textContent = about.name || 'Имя не задано';
  document.getElementById('about-bio').textContent = about.bio || 'Био не задано';

  const factsEl = document.getElementById('about-facts');
  factsEl.innerHTML = (about.facts || []).map(f => `<li>${escapeHtml(f)}</li>`).join('');
}

// Карточка
function createCard(item, type) {
  const card = document.createElement('article');
  card.className = 'card';

  const cover = item.cover || 'https://via.placeholder.com/300x450/1a1d24/4f8cff?text=' +
    encodeURIComponent(item.title.slice(0, 20));

  card.innerHTML = `
    <img src="${escapeAttr(cover)}" alt="${escapeAttr(item.title)}" loading="lazy"
         onerror="this.src='https://via.placeholder.com/300x450/1a1d24/4f8cff?text=No+Cover'">
    <div class="card-overlay">
      <h3>${escapeHtml(item.title)}</h3>
      <div class="meta">
        <span>${item.year || ''}</span>
        <span class="rating">★ ${item.myRating || '—'}</span>
      </div>
    </div>
  `;

  card.addEventListener('click', () => openModal(item, type));
  return card;
}

// Рендер игр
function renderGames() {
  const grid = document.getElementById('games-grid');
  grid.innerHTML = '';

  if (!games.length) {
    grid.innerHTML = '<div class="empty">Пока ничего не добавлено</div>';
    return;
  }

  [...games]
    .sort((a, b) => (b.myRating || 0) - (a.myRating || 0))
    .forEach(g => grid.appendChild(createCard(g, 'game')));
}

// Рендер фильмов
function renderMovies() {
  const grid = document.getElementById('movies-grid');
  grid.innerHTML = '';

  let filtered = movies.filter(m =>
    currentMovieFilter === 'all' ? true : m.type === currentMovieFilter
  );

  const sorters = {
    'year-desc': (a, b) => (b.year || 0) - (a.year || 0),
    'year-asc': (a, b) => (a.year || 0) - (b.year || 0),
    'rating-desc': (a, b) => (b.myRating || 0) - (a.myRating || 0),
    'title': (a, b) => a.title.localeCompare(b.title, 'ru'),
  };
  filtered.sort(sorters[currentSort]);

  if (!filtered.length) {
    grid.innerHTML = '<div class="empty">Пока ничего не добавлено</div>';
    return;
  }

  filtered.forEach(m => grid.appendChild(createCard(m, 'movie')));
}

// Модалка
function openModal(item, type) {
  const body = document.getElementById('modal-body');
  const cover = item.cover || 'https://via.placeholder.com/300x450/1a1d24/4f8cff?text=No+Cover';

  // Внешние рейтинги
  const extRatings = item.externalRatings || {};
  const ratingBoxes = [];

  if (extRatings.imdb) ratingBoxes.push({ source: 'IMDb', score: extRatings.imdb });
  if (extRatings.metacritic) ratingBoxes.push({ source: 'Metacritic', score: extRatings.metacritic });
  if (extRatings.rottenTomatoes) {
    const rt = extRatings.rottenTomatoes;
    ratingBoxes.push({ source: 'RT Critics', score: rt.critics + '%' });
    if (rt.audience) ratingBoxes.push({ source: 'RT Audience', score: rt.audience + '%' });
  }
  if (extRatings.openCritic) ratingBoxes.push({ source: 'OpenCritic', score: extRatings.openCritic });
  if (extRatings.steam) ratingBoxes.push({ source: 'Steam', score: extRatings.steam + '%' });

  // Доп. поля для фильма
  let extraFields = '';
  if (type === 'movie') {
    const fields = [
      ['Режиссёр', item.director],
      ['Бюджет', item.budget],
      ['Прокатчик', item.distributor],
      ['Тип', item.type === 'series' ? 'Сериал' : 'Фильм'],
    ];
    extraFields = fields.filter(([, v]) => v).map(([k, v]) => `
      <p><span class="label">${k}:</span> <span class="value">${escapeHtml(String(v))}</span></p>
    `).join('');
  } else {
    const fields = [
      ['Платформа', item.platform],
      ['Жанр', Array.isArray(item.genre) ? item.genre.join(', ') : item.genre],
    ];
    extraFields = fields.filter(([, v]) => v).map(([k, v]) => `
      <p><span class="label">${k}:</span> <span class="value">${escapeHtml(String(v))}</span></p>
    `).join('');
  }

  body.innerHTML = `
    <div class="modal-hero">
      <img src="${escapeAttr(cover)}" alt="${escapeAttr(item.title)}"
           onerror="this.src='https://via.placeholder.com/300x450/1a1d24/4f8cff?text=No+Cover'">
      <div class="modal-hero-info">
        <h2>${escapeHtml(item.title)}</h2>
        <div class="subtitle">${item.year || ''}</div>
        ${extraFields}
      </div>
    </div>

    ${item.description ? `<p>${escapeHtml(item.description)}</p>` : ''}

    <div class="my-rating">
      <strong>Моя оценка:</strong> ★ ${item.myRating || '—'}/10
    </div>

    ${item.myComment ? `<div class="my-comment">«${escapeHtml(item.myComment)}»</div>` : ''}

    ${ratingBoxes.length ? `
      <h3 style="margin-top:20px; margin-bottom:12px;">Внешние рейтинги</h3>
      <div class="ratings-grid">
        ${ratingBoxes.map(r => `
          <div class="rating-box">
            <div class="source">${escapeHtml(r.source)}</div>
            <div class="score">${escapeHtml(String(r.score))}</div>
          </div>
        `).join('')}
      </div>
    ` : ''}
  `;

  document.getElementById('modal').classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  document.getElementById('modal').classList.remove('open');
  document.body.style.overflow = '';
}

// Утилиты
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
function escapeAttr(str) { return escapeHtml(str); }

// Инициализация
document.addEventListener('DOMContentLoaded', () => {
  loadData();

  // Вкладки
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById('tab-' + tab.dataset.tab).classList.add('active');
    });
  });

  // Фильтры фильмов
  document.querySelectorAll('.filter').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentMovieFilter = btn.dataset.type;
      renderMovies();
    });
  });

  // Сортировка
  document.getElementById('sort-select').addEventListener('change', (e) => {
    currentSort = e.target.value;
    renderMovies();
  });

  // Модалка
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal').addEventListener('click', (e) => {
    if (e.target.id === 'modal') closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });
});