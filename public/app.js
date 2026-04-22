// ============================================================
// KING PONG — Frontend App
// ============================================================

const state = {
  characters: [],
  players: [],
  tournament: null,
  selectedChar: null,
  adminPassword: null,
};

// ============================================================
// API HELPER
// ============================================================
async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (state.adminPassword && opts.admin) headers['x-admin-password'] = state.adminPassword;
  const res = await fetch(path, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// ============================================================
// TAB SWITCHING
// ============================================================
document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    document.getElementById(`tab-${tab}`).classList.add('active');
    refreshTab(tab);
  });
});

function refreshTab(tab) {
  switch (tab) {
    case 'overview': loadOverview(); break;
    case 'register': loadCharacters(); break;
    case 'players':  loadPlayers(); break;
    case 'groups':   loadStandings(); break;
    case 'matches':  loadMatches(); break;
    case 'knockout': loadKnockout(); break;
    case 'album':    loadAlbum(); break;
    case 'admin':    if (state.adminPassword) loadAdmin(); break;
  }
}

// ============================================================
// OVERVIEW
// ============================================================
async function loadOverview() {
  try {
    const t = await api('/api/tournament');
    state.tournament = t;

    // Status banner
    const banner = document.getElementById('status-banner');
    const statusLabels = {
      registration: '📝 REGISTRATIES OPEN',
      group_stage:  '⚔️ GROEPSFASE ACTIEF',
      knockout:     '🪜 KNOCKOUT FASE',
      completed:    '👑 TOERNOOI AFGELOPEN',
    };
    banner.textContent = statusLabels[t.status] || t.status;
    banner.className = 'status-banner ' + t.status;

    // Stats
    document.getElementById('stat-players').textContent = t.player_count;
    document.getElementById('stat-status').textContent = {
      registration: 'OPEN',
      group_stage: 'GROEP',
      knockout: 'KNOCK',
      completed: 'DONE'
    }[t.status] || '—';

    const matches = await api('/api/matches');
    const played = matches.filter(m => m.winner_id).length;
    document.getElementById('stat-matches').textContent = matches.length;
    document.getElementById('stat-played').textContent = played;

    // Champion
    if (t.champion) {
      document.getElementById('champion-panel').style.display = 'block';
      const charInfo = state.characters.find(c => c.id === t.champion.character);
      const emoji = charInfo ? charInfo.emoji : '👑';
      document.getElementById('champion-display').innerHTML =
        `${emoji} <strong>${escapeHtml(t.champion.name)}</strong> 👑`;
    }
  } catch (e) {
    console.error('loadOverview', e);
  }
}

// ============================================================
// CHARACTERS / REGISTRATION
// ============================================================
async function loadCharacters() {
  try {
    const chars = await api('/api/characters');
    state.characters = chars;
    const grid = document.getElementById('character-grid');
    grid.innerHTML = chars.map(c => `
      <div class="char-card ${c.taken ? 'taken' : ''}" data-id="${c.id}">
        <div class="char-emoji">${c.emoji}</div>
        <div class="char-name">${c.name}</div>
      </div>
    `).join('');

    grid.querySelectorAll('.char-card').forEach(card => {
      if (card.classList.contains('taken')) return;
      card.addEventListener('click', () => {
        grid.querySelectorAll('.char-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        state.selectedChar = card.dataset.id;
      });
    });
  } catch (e) {
    console.error(e);
  }
}

document.getElementById('register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const feedback = document.getElementById('reg-feedback');
  const name = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  if (!state.selectedChar) {
    feedback.textContent = '⚠️ Kies eerst een karakter!';
    feedback.className = 'feedback error';
    return;
  }
  try {
    await api('/api/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, character: state.selectedChar }),
    });
    feedback.textContent = `🎉 ${name} is geregistreerd! Veel succes!`;
    feedback.className = 'feedback success';
    document.getElementById('register-form').reset();
    state.selectedChar = null;
    await loadCharacters();
    await loadOverview();
  } catch (err) {
    feedback.textContent = '❌ ' + err.message;
    feedback.className = 'feedback error';
  }
});

// ============================================================
// PLAYERS LIST
// ============================================================
async function loadPlayers() {
  try {
    if (!state.characters.length) await loadCharacters();
    const players = await api('/api/players');
    state.players = players;
    const container = document.getElementById('players-list');
    if (!players.length) {
      container.innerHTML = '<p class="subtle">Nog geen uitdagers geregistreerd. Klim in je trein en registreer je!</p>';
      return;
    }
    container.innerHTML = players.map(p => {
      const char = state.characters.find(c => c.id === p.character);
      return `
        <div class="player-card">
          <div class="player-emoji">${char ? char.emoji : '🎮'}</div>
          <div class="player-info">
            <div class="player-name">${escapeHtml(p.name)}</div>
            <div class="player-char">${char ? char.name : p.character}</div>
          </div>
        </div>
      `;
    }).join('');
  } catch (e) {
    console.error(e);
  }
}

// ============================================================
// STANDINGS
// ============================================================
async function loadStandings() {
  try {
    const { groups } = await api('/api/standings');
    const container = document.getElementById('groups-container');
    if (!groups.length) {
      container.innerHTML = '<p class="subtle">Het speelschema is nog niet gegenereerd. De beheerder moet dit doen zodra iedereen geregistreerd is.</p>';
      return;
    }
    if (!state.characters.length) await loadCharacters();

    container.innerHTML = groups.map(g => {
      const numGroups = groups.length;
      const qualifyCount = numGroups === 1 ? 4 : 2;
      const rows = g.standings.map((s, idx) => {
        const qualified = idx < qualifyCount ? 'qualified' : '';
        const char = state.characters.find(c => c.id === s.character);
        return `
          <tr class="${qualified}">
            <td>${idx + 1}</td>
            <td class="name-cell">${char ? char.emoji : ''} ${escapeHtml(s.name)}</td>
            <td>${s.played}</td>
            <td>${s.won}</td>
            <td>${s.lost}</td>
            <td>${s.points_for}</td>
            <td>${s.points_against}</td>
            <td>${s.point_diff > 0 ? '+' : ''}${s.point_diff}</td>
            <td><strong>${s.match_points}</strong></td>
          </tr>
        `;
      }).join('');
      return `
        <div class="group-block">
          <div class="group-name">🏆 GROEP ${g.name}</div>
          <table class="standings-table">
            <thead>
              <tr>
                <th>#</th><th>SPELER</th><th>GS</th><th>W</th><th>V</th>
                <th>PV</th><th>PT</th><th>+/-</th><th>PTN</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    }).join('');
  } catch (e) {
    console.error(e);
  }
}

// ============================================================
// MATCHES
// ============================================================
async function loadMatches() {
  try {
    const matches = await api('/api/matches?stage=group');
    const container = document.getElementById('matches-container');
    if (!matches.length) {
      container.innerHTML = '<p class="subtle">Nog geen wedstrijden gepland. Het schema wordt gegenereerd zodra alle spelers geregistreerd zijn.</p>';
      return;
    }
    if (!state.characters.length) await loadCharacters();

    // Group by group_name
    const byGroup = {};
    matches.forEach(m => {
      const key = `Groep ${m.group_name}`;
      if (!byGroup[key]) byGroup[key] = [];
      byGroup[key].push(m);
    });

    container.innerHTML = Object.entries(byGroup).map(([group, ms]) => {
      const byRound = {};
      ms.forEach(m => {
        if (!byRound[m.round_label]) byRound[m.round_label] = [];
        byRound[m.round_label].push(m);
      });
      return `
        <div class="matches-group">
          <div class="matches-head">🏆 ${group}</div>
          ${Object.entries(byRound).map(([round, rms]) => `
            <div class="matches-head" style="font-size:10px; color: var(--dk-orange); margin-top:16px;">${round}</div>
            ${rms.map(m => renderMatch(m)).join('')}
          `).join('')}
        </div>
      `;
    }).join('');
  } catch (e) {
    console.error(e);
  }
}

function renderMatch(m) {
  const c1 = state.characters.find(c => c.id === m.player1_character);
  const c2 = state.characters.find(c => c.id === m.player2_character);
  const e1 = c1 ? c1.emoji : '👤';
  const e2 = c2 ? c2.emoji : '👤';
  const played = m.winner_id != null;
  const w1 = m.winner_id === m.player1_id ? 'winner' : '';
  const w2 = m.winner_id === m.player2_id ? 'winner' : '';
  const p1name = m.player1_name || '<em>TBD</em>';
  const p2name = m.player2_name || '<em>TBD</em>';
  return `
    <div class="match-card ${played ? 'played' : ''}">
      <div class="side ${w1}">${e1} ${escapeHtml(p1name)}</div>
      ${played
        ? `<div class="score">${m.score1} — ${m.score2}</div>`
        : `<div class="vs">VS</div>`
      }
      <div class="side right ${w2}">${escapeHtml(p2name)} ${e2}</div>
      <button class="photo-btn" data-match-id="${m.id}">📸 FOTO'S & COMMENTAREN</button>
    </div>
  `;
}

// ============================================================
// KNOCKOUT BRACKET
// ============================================================
async function loadKnockout() {
  try {
    const matches = await api('/api/matches?stage=knockout');
    const container = document.getElementById('knockout-container');
    if (!matches.length) {
      container.innerHTML = '<p class="subtle">De knockout-fase is nog niet begonnen. Eerst moet de groepsfase afgerond worden.</p>';
      return;
    }
    if (!state.characters.length) await loadCharacters();

    // Group by round_label
    const byRound = {};
    matches.forEach(m => {
      if (!byRound[m.round_label]) byRound[m.round_label] = [];
      byRound[m.round_label].push(m);
    });
    const roundOrder = ['1/8 Finale', 'Kwartfinale', 'Halve Finale', 'Finale'];
    const sortedRounds = Object.keys(byRound).sort((a, b) => roundOrder.indexOf(a) - roundOrder.indexOf(b));

    container.innerHTML = `
      <div class="bracket">
        ${sortedRounds.map(round => `
          <div class="bracket-round">
            <div class="bracket-round-name">${round}</div>
            ${byRound[round].map(m => renderBracketMatch(m, round === 'Finale')).join('')}
          </div>
        `).join('')}
      </div>
    `;
  } catch (e) {
    console.error(e);
  }
}

function renderBracketMatch(m, isFinal) {
  const c1 = state.characters.find(c => c.id === m.player1_character);
  const c2 = state.characters.find(c => c.id === m.player2_character);
  const e1 = c1 ? c1.emoji : '👤';
  const e2 = c2 ? c2.emoji : '👤';
  const p1name = m.player1_name || 'TBD';
  const p2name = m.player2_name || 'TBD';
  const played = m.winner_id != null;
  const w1 = m.winner_id === m.player1_id ? 'winner' : '';
  const w2 = m.winner_id === m.player2_id ? 'winner' : '';
  return `
    <div class="bracket-match ${played ? 'done' : ''} ${isFinal ? 'final-match' : ''}">
      <div class="bracket-row ${w1}">
        <span><span class="seed">${m.seed_a || ''}</span>${e1} ${escapeHtml(p1name)}</span>
        ${played ? `<span class="score-mini">${m.score1}</span>` : ''}
      </div>
      <div class="bracket-row ${w2}">
        <span><span class="seed">${m.seed_b || ''}</span>${e2} ${escapeHtml(p2name)}</span>
        ${played ? `<span class="score-mini">${m.score2}</span>` : ''}
      </div>
      <button class="photo-btn" data-match-id="${m.id}">📸</button>
    </div>
  `;
}

// ============================================================
// ADMIN
// ============================================================
document.getElementById('admin-login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const pw = document.getElementById('admin-pw').value;
  const fb = document.getElementById('admin-feedback');
  try {
    const res = await fetch('/api/admin/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pw }),
    });
    if (!res.ok) throw new Error('Wachtwoord incorrect');
    state.adminPassword = pw;
    document.getElementById('admin-login').style.display = 'none';
    document.getElementById('admin-panel').style.display = 'block';
    await loadAdmin();
  } catch (err) {
    fb.textContent = '❌ ' + err.message;
    fb.className = 'feedback error';
  }
});

document.getElementById('admin-logout').addEventListener('click', () => {
  state.adminPassword = null;
  document.getElementById('admin-login').style.display = 'block';
  document.getElementById('admin-panel').style.display = 'none';
  document.getElementById('admin-pw').value = '';
});

document.getElementById('admin-gen-schedule').addEventListener('click', async () => {
  if (!confirm('Schema genereren? Na deze actie kunnen geen nieuwe spelers meer registreren.')) return;
  try {
    const info = await api('/api/admin/generate-schedule', {
      method: 'POST', admin: true, body: JSON.stringify({})
    });
    alert(`✅ Schema gegenereerd: ${info.numGroups} groep(en), ${info.totalPlayers} spelers`);
    await loadAdmin();
    await loadOverview();
  } catch (e) { alert('❌ ' + e.message); }
});

document.getElementById('admin-gen-knockout').addEventListener('click', async () => {
  if (!confirm('Weet je zeker dat alle groepswedstrijden gespeeld zijn?')) return;
  try {
    await api('/api/admin/generate-knockout', {
      method: 'POST', admin: true, body: JSON.stringify({})
    });
    alert('✅ Knockout-fase gestart!');
    await loadAdmin();
  } catch (e) { alert('❌ ' + e.message); }
});

document.getElementById('admin-refresh').addEventListener('click', loadAdmin);

document.getElementById('admin-reset').addEventListener('click', async () => {
  if (!confirm('⚠️ DIT WIST ALLES. Alle spelers, wedstrijden en resultaten. Weet je het zeker?')) return;
  if (!confirm('Echt zeker? Dit is onomkeerbaar.')) return;
  try {
    await api('/api/admin/reset', {
      method: 'POST', admin: true, body: JSON.stringify({})
    });
    alert('💥 Alles gereset');
    await loadAdmin();
    await loadOverview();
  } catch (e) { alert('❌ ' + e.message); }
});

async function loadAdmin() {
  try {
    const matches = await api('/api/matches');
    if (!state.characters.length) await loadCharacters();

    const pending = matches.filter(m => m.player1_id && m.player2_id && m.winner_id == null);
    const played  = matches.filter(m => m.winner_id != null);

    const container = document.getElementById('admin-matches');
    if (!matches.length) {
      container.innerHTML = '<p class="subtle">Nog geen wedstrijden. Genereer eerst het schema.</p>';
    } else {
      container.innerHTML = `
        <p class="subtle">Nog te spelen: ${pending.length} · Gespeeld: ${played.length}</p>
        ${pending.length ? `<h4 class="section-head" style="font-size:10px;">NOG TE SPELEN</h4>` : ''}
        ${pending.map(m => renderAdminMatch(m, false)).join('')}
        ${played.length ? `<h4 class="section-head" style="font-size:10px;">GESPEELD (aanpassen mogelijk)</h4>` : ''}
        ${played.map(m => renderAdminMatch(m, true)).join('')}
      `;

      container.querySelectorAll('.submit-result').forEach(btn => {
        btn.addEventListener('click', async () => {
          const row = btn.closest('.admin-match-row');
          const id = row.dataset.id;
          const s1 = row.querySelector('.score1').value;
          const s2 = row.querySelector('.score2').value;
          if (s1 === '' || s2 === '') { alert('Vul beide scores in'); return; }
          try {
            await api('/api/admin/result', {
              method: 'POST', admin: true,
              body: JSON.stringify({ match_id: Number(id), score1: Number(s1), score2: Number(s2) })
            });
            await loadAdmin();
          } catch (e) { alert('❌ ' + e.message); }
        });
      });
    }

    // Emails
    const players = await api('/api/admin/players', { admin: true });
    const emailsContainer = document.getElementById('admin-emails');
    if (!players.length) {
      emailsContainer.innerHTML = '<p class="subtle">Nog geen emails.</p>';
    } else {
      emailsContainer.innerHTML = players.map(p =>
        `<div class="email-row">👾 <strong>${escapeHtml(p.name)}</strong> — ${escapeHtml(p.email)}</div>`
      ).join('');
    }
  } catch (e) {
    console.error('loadAdmin', e);
  }
}

function renderAdminMatch(m, done) {
  const c1 = state.characters.find(c => c.id === m.player1_character);
  const c2 = state.characters.find(c => c.id === m.player2_character);
  const e1 = c1 ? c1.emoji : '👤';
  const e2 = c2 ? c2.emoji : '👤';
  const p1 = m.player1_name || 'TBD';
  const p2 = m.player2_name || 'TBD';
  const stageLabel = m.stage === 'knockout' ? m.round_label : `Groep ${m.group_name} · ${m.round_label}`;
  return `
    <div class="admin-match-row ${done ? 'done' : ''}" data-id="${m.id}">
      <div>
        <div class="mini-label">${stageLabel}</div>
        ${e1} ${escapeHtml(p1)} <span style="color: var(--dk-red);">VS</span> ${escapeHtml(p2)} ${e2}
      </div>
      <div><div class="mini-label">P1</div><input type="number" class="score1" min="0" value="${m.score1 ?? ''}"></div>
      <div style="font-family: var(--font-pixel); font-size: 14px; color: var(--dk-yellow);">—</div>
      <div><div class="mini-label">P2</div><input type="number" class="score2" min="0" value="${m.score2 ?? ''}"></div>
      <button class="submit-result">${done ? 'UPDATE' : 'INVOEREN'}</button>
    </div>
  `;
}

// ============================================================
// PHOTOS / COMMENTS / ALBUM
// ============================================================

const modal = document.getElementById('match-modal');
const modalHeader = document.getElementById('modal-header');
const modalPhotos = document.getElementById('modal-photos');
const modalComments = document.getElementById('modal-comments');
const photoForm = document.getElementById('photo-form');
const commentForm = document.getElementById('comment-form');

let currentMatchId = null;

// Delegated click handler: any "📸" button on a match card opens the modal
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.photo-btn');
  if (btn && btn.dataset.matchId) {
    openMatchModal(Number(btn.dataset.matchId));
  }
});

document.querySelector('.modal-close').addEventListener('click', closeMatchModal);
document.querySelector('.modal-backdrop').addEventListener('click', closeMatchModal);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (document.getElementById('lightbox').style.display !== 'none') closeLightbox();
    else if (modal.style.display !== 'none') closeMatchModal();
  }
});

async function openMatchModal(matchId) {
  currentMatchId = matchId;
  modal.style.display = 'flex';
  document.body.style.overflow = 'hidden';

  // Fetch match info by pulling from all matches (we don't have a single-match endpoint)
  try {
    const all = await api('/api/matches');
    const m = all.find(x => x.id === matchId);
    if (!state.characters.length) await loadCharacters();
    renderModalHeader(m);
    await refreshModalPhotos();
    await refreshModalComments();
  } catch (e) {
    modalHeader.textContent = 'Kon wedstrijd niet laden';
  }
}

function closeMatchModal() {
  modal.style.display = 'none';
  document.body.style.overflow = '';
  currentMatchId = null;
  document.getElementById('photo-feedback').textContent = '';
  document.getElementById('comment-feedback').textContent = '';
  photoForm.reset();
  commentForm.reset();
}

function renderModalHeader(m) {
  if (!m) { modalHeader.innerHTML = 'Onbekende wedstrijd'; return; }
  const c1 = state.characters.find(c => c.id === m.player1_character);
  const c2 = state.characters.find(c => c.id === m.player2_character);
  const e1 = c1 ? c1.emoji : '👤';
  const e2 = c2 ? c2.emoji : '👤';
  const p1 = m.player1_name || 'TBD';
  const p2 = m.player2_name || 'TBD';
  const stage = m.stage === 'group'
    ? `GROEP ${m.group_name} · ${m.round_label}`
    : m.round_label;
  const score = (m.winner_id != null)
    ? `<span class="score-big">${m.score1} — ${m.score2}</span>`
    : `<span class="score-big">VS</span>`;
  modalHeader.innerHTML = `
    <div class="stage-tag">${stage}</div>
    ${e1} ${escapeHtml(p1)} &nbsp;vs&nbsp; ${escapeHtml(p2)} ${e2}
    ${score}
  `;
}

async function refreshModalPhotos() {
  try {
    const photos = await api(`/api/matches/${currentMatchId}/photos`);
    if (!photos.length) {
      modalPhotos.innerHTML = '<div class="empty-hint">Nog geen foto\'s. Upload de eerste!</div>';
      return;
    }
    modalPhotos.innerHTML = photos.map(p => `
      <div class="photo-tile" data-photo-id="${p.id}" data-caption="${escapeHtml(p.caption || '')}" data-uploader="${escapeHtml(p.uploader_name)}">
        <img src="/api/photos/${p.id}" alt="${escapeHtml(p.caption || 'match photo')}" loading="lazy">
        <div class="tile-caption">
          <div class="tile-uploader">${escapeHtml(p.uploader_name)}</div>
          ${p.caption ? escapeHtml(p.caption) : ''}
        </div>
      </div>
    `).join('');
    modalPhotos.querySelectorAll('.photo-tile').forEach(tile => {
      tile.addEventListener('click', () => {
        openLightbox(tile.dataset.photoId, tile.dataset.caption, tile.dataset.uploader);
      });
    });
  } catch (e) {
    console.error(e);
  }
}

async function refreshModalComments() {
  try {
    const comments = await api(`/api/matches/${currentMatchId}/comments`);
    if (!comments.length) {
      modalComments.innerHTML = '<div class="empty-hint">Nog geen commentaren. Deel je mening!</div>';
      return;
    }
    modalComments.innerHTML = comments.map(c => `
      <div class="comment-card">
        <div class="comment-author">
          ${escapeHtml(c.author_name)}
          <span class="comment-date">${formatDate(c.created_at)}</span>
        </div>
        <div class="comment-body">${escapeHtml(c.body)}</div>
      </div>
    `).join('');
  } catch (e) {
    console.error(e);
  }
}

// Compress image in-browser before upload: resize to max 1600px and JPEG 0.85
async function compressImage(file) {
  return new Promise((resolve, reject) => {
    // GIFs we don't compress (preserve animation)
    if (file.type === 'image/gif') {
      const r = new FileReader();
      r.onload = () => resolve({ data: r.result.split(',')[1], mime: 'image/gif' });
      r.onerror = reject;
      r.readAsDataURL(file);
      return;
    }
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const MAX = 1600;
        let { width, height } = img;
        if (width > MAX || height > MAX) {
          const scale = Math.min(MAX / width, MAX / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve({ data: dataUrl.split(',')[1], mime: 'image/jpeg' });
      };
      img.onerror = reject;
      img.src = r.result;
    };
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

photoForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fb = document.getElementById('photo-feedback');
  const uploader = document.getElementById('photo-uploader').value.trim();
  const fileInput = document.getElementById('photo-file');
  const caption = document.getElementById('photo-caption').value.trim();
  if (!fileInput.files[0]) {
    fb.textContent = '⚠️ Kies een foto'; fb.className = 'feedback error'; return;
  }
  fb.textContent = '⏳ Foto wordt verwerkt...'; fb.className = 'feedback';
  try {
    const { data, mime } = await compressImage(fileInput.files[0]);
    await api(`/api/matches/${currentMatchId}/photos`, {
      method: 'POST',
      body: JSON.stringify({ uploader_name: uploader, caption, image_data: data, mime_type: mime }),
    });
    fb.textContent = '✅ Foto geüpload!'; fb.className = 'feedback success';
    photoForm.reset();
    await refreshModalPhotos();
  } catch (err) {
    fb.textContent = '❌ ' + err.message; fb.className = 'feedback error';
  }
});

commentForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fb = document.getElementById('comment-feedback');
  const author = document.getElementById('comment-author').value.trim();
  const body = document.getElementById('comment-body').value.trim();
  try {
    await api(`/api/matches/${currentMatchId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ author_name: author, body }),
    });
    fb.textContent = '✅ Commentaar geplaatst!'; fb.className = 'feedback success';
    commentForm.reset();
    await refreshModalComments();
  } catch (err) {
    fb.textContent = '❌ ' + err.message; fb.className = 'feedback error';
  }
});

// LIGHTBOX
const lightbox = document.getElementById('lightbox');
function openLightbox(photoId, caption, uploader) {
  document.getElementById('lightbox-img').src = `/api/photos/${photoId}`;
  const cap = document.getElementById('lightbox-caption');
  cap.textContent = uploader + (caption ? ' · ' + caption : '');
  lightbox.style.display = 'flex';
}
function closeLightbox() {
  lightbox.style.display = 'none';
  document.getElementById('lightbox-img').src = '';
}
lightbox.addEventListener('click', closeLightbox);

// ALBUM TAB
async function loadAlbum() {
  try {
    if (!state.characters.length) await loadCharacters();
    const photos = await api('/api/album');
    const container = document.getElementById('album-container');
    if (!photos.length) {
      container.innerHTML = '<div class="empty-hint">📷 Nog geen foto\'s geüpload. Ga naar een wedstrijd en post de eerste herinnering!</div>';
      return;
    }
    container.innerHTML = photos.map(p => {
      const c1 = state.characters.find(c => c.id === p.player1_character);
      const c2 = state.characters.find(c => c.id === p.player2_character);
      const e1 = c1 ? c1.emoji : '👤';
      const e2 = c2 ? c2.emoji : '👤';
      const p1 = p.player1_name || 'TBD';
      const p2 = p.player2_name || 'TBD';
      const stage = p.stage === 'group' ? `GROEP ${p.group_name} · ${p.round_label}` : p.round_label;
      const score = (p.winner_id != null) ? ` · ${p.score1}–${p.score2}` : '';
      return `
        <div class="album-card">
          <img class="album-img" src="/api/photos/${p.id}" alt="${escapeHtml(p.caption || '')}"
               loading="lazy"
               data-photo-id="${p.id}"
               data-caption="${escapeHtml(p.caption || '')}"
               data-uploader="${escapeHtml(p.uploader_name)}">
          <div class="album-meta">
            <div class="album-match">${stage}${score}</div>
            <div>${e1} ${escapeHtml(p1)} vs ${escapeHtml(p2)} ${e2}</div>
            ${p.caption ? `<div class="album-caption">"${escapeHtml(p.caption)}"</div>` : ''}
            <div class="album-uploader">📸 ${escapeHtml(p.uploader_name)} · ${formatDate(p.created_at)}</div>
          </div>
        </div>
      `;
    }).join('');
    container.querySelectorAll('.album-img').forEach(img => {
      img.addEventListener('click', () => {
        openLightbox(img.dataset.photoId, img.dataset.caption, img.dataset.uploader);
      });
    });
  } catch (e) {
    console.error('loadAlbum', e);
  }
}

function formatDate(iso) {
  if (!iso) return '';
  // SQL CURRENT_TIMESTAMP is 'YYYY-MM-DD HH:MM:SS' in UTC
  const d = new Date(iso.replace(' ', 'T') + 'Z');
  if (isNaN(d)) return iso;
  return d.toLocaleString('nl-BE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

// ============================================================
// UTILITIES
// ============================================================
function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ============================================================
// BOOT
// ============================================================
(async () => {
  await loadCharacters();
  await loadOverview();
})();
