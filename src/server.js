const express = require('express');
const path = require('path');
const db = require('./db');

const app = express();
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

// tournament module requires db to be initialised first; load it lazily
let tournament;

// ============================================================
// Admin check middleware
// ============================================================
function requireAdmin(req, res, next) {
  const pw = req.headers['x-admin-password'] || req.body?.admin_password;
  const stored = db.prepare('SELECT value FROM admin_config WHERE key = ?').get('admin_password');
  if (!pw || pw !== stored.value) {
    return res.status(401).json({ error: 'Admin-wachtwoord vereist of incorrect' });
  }
  next();
}

// ============================================================
// PUBLIC ROUTES
// ============================================================

app.get('/api/characters', (req, res) => {
  const used = new Set(db.prepare('SELECT character FROM players').all().map(r => r.character));
  const chars = tournament.getCharacters().map(c => ({ ...c, taken: used.has(c.id) }));
  res.json(chars);
});

app.get('/api/players', (req, res) => {
  const players = db.prepare(`
    SELECT id, name, character, created_at FROM players ORDER BY created_at ASC
  `).all();
  res.json(players);
});

app.post('/api/register', (req, res) => {
  try {
    const { name, email, character } = req.body;
    const t = db.prepare('SELECT * FROM tournament WHERE id = 1').get();
    if (t.status !== 'registration') {
      return res.status(403).json({ error: 'Registraties zijn gesloten — het toernooi is begonnen' });
    }
    if (!name || !email || !character) {
      return res.status(400).json({ error: 'Naam, email en karakter zijn verplicht' });
    }
    if (name.length < 2 || name.length > 30) {
      return res.status(400).json({ error: 'Naam moet tussen 2 en 30 karakters zijn' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Ongeldig emailadres' });
    }
    if (!tournament.getCharacter(character)) {
      return res.status(400).json({ error: 'Onbekend karakter' });
    }

    // Check character availability
    const existingChar = db.prepare('SELECT name FROM players WHERE character = ?').get(character);
    if (existingChar) {
      return res.status(409).json({ error: `Karakter is al gekozen door ${existingChar.name}` });
    }

    try {
      const r = db.prepare('INSERT INTO players (name, email, character) VALUES (?, ?, ?)')
                  .run(name.trim(), email.trim().toLowerCase(), character);
      res.json({ id: r.lastInsertRowid, name, character });
    } catch (e) {
      if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        return res.status(409).json({ error: 'Deze naam is al gekozen' });
      }
      throw e;
    }
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/tournament', (req, res) => {
  const t = db.prepare('SELECT * FROM tournament WHERE id = 1').get();
  const playerCount = db.prepare('SELECT COUNT(*) AS c FROM players').get().c;
  const champion = tournament.getChampion();
  res.json({
    status: t.status,
    schedule_generated: !!t.schedule_generated,
    knockout_generated: !!t.knockout_generated,
    player_count: playerCount,
    champion,
    start_date: '2026-05-01',
    final_date: '2026-09-05'
  });
});

app.get('/api/standings', (req, res) => {
  const t = db.prepare('SELECT * FROM tournament WHERE id = 1').get();
  if (!t.schedule_generated) return res.json({ groups: [] });
  res.json({ groups: tournament.getAllGroupStandings() });
});

app.get('/api/matches', (req, res) => {
  const { stage } = req.query;
  let matches;
  if (stage) {
    matches = db.prepare(`
      SELECT m.*, p1.name AS player1_name, p1.character AS player1_character,
                  p2.name AS player2_name, p2.character AS player2_character,
                  w.name AS winner_name
      FROM matches m
      LEFT JOIN players p1 ON p1.id = m.player1_id
      LEFT JOIN players p2 ON p2.id = m.player2_id
      LEFT JOIN players w  ON w.id  = m.winner_id
      WHERE m.stage = ?
      ORDER BY m.id
    `).all(stage);
  } else {
    matches = db.prepare(`
      SELECT m.*, p1.name AS player1_name, p1.character AS player1_character,
                  p2.name AS player2_name, p2.character AS player2_character,
                  w.name AS winner_name
      FROM matches m
      LEFT JOIN players p1 ON p1.id = m.player1_id
      LEFT JOIN players p2 ON p2.id = m.player2_id
      LEFT JOIN players w  ON w.id  = m.winner_id
      ORDER BY m.stage, m.group_name, m.id
    `).all();
  }
  res.json(matches);
});

// ============================================================
// PHOTOS & COMMENTS (public, no auth)
// ============================================================

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;          // 3 MB per photo after base64
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

app.get('/api/matches/:id/photos', (req, res) => {
  const matchId = Number(req.params.id);
  if (!Number.isInteger(matchId)) return res.status(400).json({ error: 'Ongeldige wedstrijd-id' });
  // Return photos WITHOUT image_data (keep listing light); a separate endpoint streams the image
  const photos = db.prepare(`
    SELECT id, match_id, uploader_name, caption, mime_type, created_at
    FROM match_photos WHERE match_id = ? ORDER BY created_at ASC
  `).all(matchId);
  res.json(photos);
});

app.get('/api/photos/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).send('Bad id');
  const row = db.prepare('SELECT image_data, mime_type FROM match_photos WHERE id = ?').get(id);
  if (!row) return res.status(404).send('Not found');
  const buffer = Buffer.from(row.image_data, 'base64');
  res.set('Content-Type', row.mime_type);
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(buffer);
});

app.post('/api/matches/:id/photos', (req, res) => {
  try {
    const matchId = Number(req.params.id);
    const { uploader_name, caption, image_data, mime_type } = req.body || {};

    if (!Number.isInteger(matchId)) return res.status(400).json({ error: 'Ongeldige wedstrijd-id' });
    const match = db.prepare('SELECT id FROM matches WHERE id = ?').get(matchId);
    if (!match) return res.status(404).json({ error: 'Wedstrijd niet gevonden' });

    if (!uploader_name || typeof uploader_name !== 'string' || uploader_name.trim().length < 2) {
      return res.status(400).json({ error: 'Naam is verplicht (min. 2 karakters)' });
    }
    if (!image_data || typeof image_data !== 'string') {
      return res.status(400).json({ error: 'Foto ontbreekt' });
    }
    if (!mime_type || !ALLOWED_MIME.has(mime_type)) {
      return res.status(400).json({ error: 'Enkel JPG, PNG, WebP of GIF toegestaan' });
    }
    // image_data is base64; rough byte size = length * 3/4
    const approxBytes = Math.floor(image_data.length * 0.75);
    if (approxBytes > MAX_IMAGE_BYTES) {
      return res.status(413).json({ error: 'Foto te groot (max 3 MB). Probeer te compresseren.' });
    }
    const captionClean = (caption || '').toString().slice(0, 500);

    const r = db.prepare(`
      INSERT INTO match_photos (match_id, uploader_name, caption, image_data, mime_type)
      VALUES (?, ?, ?, ?, ?)
    `).run(matchId, uploader_name.trim().slice(0, 40), captionClean, image_data, mime_type);

    res.json({ id: r.lastInsertRowid });
  } catch (e) {
    console.error('upload photo', e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/matches/:id/comments', (req, res) => {
  const matchId = Number(req.params.id);
  if (!Number.isInteger(matchId)) return res.status(400).json({ error: 'Ongeldige wedstrijd-id' });
  const comments = db.prepare(`
    SELECT id, match_id, author_name, body, created_at
    FROM match_comments WHERE match_id = ? ORDER BY created_at ASC
  `).all(matchId);
  res.json(comments);
});

app.post('/api/matches/:id/comments', (req, res) => {
  try {
    const matchId = Number(req.params.id);
    const { author_name, body } = req.body || {};
    if (!Number.isInteger(matchId)) return res.status(400).json({ error: 'Ongeldige wedstrijd-id' });
    const match = db.prepare('SELECT id FROM matches WHERE id = ?').get(matchId);
    if (!match) return res.status(404).json({ error: 'Wedstrijd niet gevonden' });
    if (!author_name || author_name.trim().length < 2) {
      return res.status(400).json({ error: 'Naam is verplicht (min. 2 karakters)' });
    }
    if (!body || body.trim().length < 1) {
      return res.status(400).json({ error: 'Commentaar is leeg' });
    }
    if (body.length > 1000) {
      return res.status(400).json({ error: 'Commentaar te lang (max 1000 karakters)' });
    }

    const r = db.prepare(`
      INSERT INTO match_comments (match_id, author_name, body)
      VALUES (?, ?, ?)
    `).run(matchId, author_name.trim().slice(0, 40), body.trim());
    res.json({ id: r.lastInsertRowid });
  } catch (e) {
    console.error('post comment', e);
    res.status(500).json({ error: e.message });
  }
});

// Album endpoint: all photos with match context, newest first
app.get('/api/album', (req, res) => {
  const rows = db.prepare(`
    SELECT ph.id, ph.match_id, ph.uploader_name, ph.caption, ph.created_at,
           m.stage, m.group_name, m.round_label,
           p1.name AS player1_name, p1.character AS player1_character,
           p2.name AS player2_name, p2.character AS player2_character,
           m.score1, m.score2, m.winner_id
    FROM match_photos ph
    JOIN matches m ON m.id = ph.match_id
    LEFT JOIN players p1 ON p1.id = m.player1_id
    LEFT JOIN players p2 ON p2.id = m.player2_id
    ORDER BY ph.created_at DESC
  `).all();
  res.json(rows);
});

// ============================================================
// ADMIN ROUTES
// ============================================================

app.post('/api/admin/verify', (req, res) => {
  const stored = db.prepare('SELECT value FROM admin_config WHERE key = ?').get('admin_password');
  if (req.body?.password === stored.value) return res.json({ ok: true });
  res.status(401).json({ ok: false });
});

app.post('/api/admin/generate-schedule', requireAdmin, (req, res) => {
  try {
    const info = tournament.generateGroupStage();
    res.json({ ok: true, ...info });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post('/api/admin/generate-knockout', requireAdmin, (req, res) => {
  try {
    tournament.generateKnockout();
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post('/api/admin/result', requireAdmin, (req, res) => {
  try {
    const { match_id, score1, score2 } = req.body;
    tournament.recordResult(match_id, parseInt(score1, 10), parseInt(score2, 10));
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post('/api/admin/reset', requireAdmin, (req, res) => {
  // Nuclear option: wipe everything but admin password
  const txn = db.transaction(() => {
    db.prepare('DELETE FROM match_photos').run();
    db.prepare('DELETE FROM match_comments').run();
    db.prepare('DELETE FROM matches').run();
    db.prepare('DELETE FROM group_players').run();
    db.prepare('DELETE FROM groups').run();
    db.prepare('DELETE FROM players').run();
    db.prepare('UPDATE tournament SET status = ?, schedule_generated = 0, knockout_generated = 0 WHERE id = 1')
      .run('registration');
  });
  txn();
  res.json({ ok: true });
});

app.get('/api/admin/players', requireAdmin, (req, res) => {
  const players = db.prepare('SELECT id, name, email, character, created_at FROM players ORDER BY created_at').all();
  res.json(players);
});

// ============================================================
// START
// ============================================================
const PORT = process.env.PORT || 3000;

(async () => {
  await db.init();
  db.bootstrapSchema();
  tournament = require('./tournament');

  app.listen(PORT, () => {
    console.log(`
  ╔═══════════════════════════════════════╗
  ║   🦍  KING PONG TOURNAMENT  🏓        ║
  ║   Server running on port ${PORT}       ║
  ║   Open http://localhost:${PORT}        ║
  ╚═══════════════════════════════════════╝
  `);
  });
})().catch(err => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
