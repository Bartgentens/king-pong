const db = require('./db');

// ============================================================
// CHARACTERS - Donkey Kong themed
// ============================================================
const CHARACTERS = [
  { id: 'dk',         name: 'Donkey Kong',   emoji: '🦍', color: '#8B4513' },
  { id: 'diddy',      name: 'Diddy Kong',    emoji: '🐒', color: '#E63946' },
  { id: 'mario',      name: 'Jumpman',       emoji: '👨‍🔧', color: '#D62828' },
  { id: 'pauline',    name: 'Pauline',       emoji: '👩', color: '#FFB703' },
  { id: 'cranky',     name: 'Cranky Kong',   emoji: '👴', color: '#A9927D' },
  { id: 'dixie',      name: 'Dixie Kong',    emoji: '🎀', color: '#F72585' },
  { id: 'funky',      name: 'Funky Kong',    emoji: '🏄', color: '#F4A261' },
  { id: 'lanky',      name: 'Lanky Kong',    emoji: '🤹', color: '#2A9D8F' },
  { id: 'tiny',       name: 'Tiny Kong',     emoji: '✨', color: '#B5179E' },
  { id: 'chunky',     name: 'Chunky Kong',   emoji: '💪', color: '#386641' },
  { id: 'kranky',     name: 'King K. Rool',  emoji: '👑', color: '#7209B7' },
  { id: 'rambi',      name: 'Rambi',         emoji: '🦏', color: '#6A4C93' },
  { id: 'enguarde',   name: 'Enguarde',      emoji: '🐟', color: '#277DA1' },
  { id: 'squawks',    name: 'Squawks',       emoji: '🦜', color: '#43AA8B' },
  { id: 'expresso',   name: 'Expresso',      emoji: '🦩', color: '#F3722C' },
  { id: 'winky',      name: 'Winky',         emoji: '🐸', color: '#90BE6D' }
];

function getCharacters() { return CHARACTERS; }
function getCharacter(id) { return CHARACTERS.find(c => c.id === id); }

// ============================================================
// GROUP ASSIGNMENT
// ============================================================
function decideGroupStructure(n) {
  // Returns { numGroups, sizes: [group1size, group2size, ...] }
  if (n < 3) throw new Error('Need at least 3 players');
  if (n <= 5)  return { numGroups: 1, sizes: [n] };
  if (n <= 8)  return distributeGroups(n, 2);
  if (n <= 12) return distributeGroups(n, 3);
  if (n <= 16) return distributeGroups(n, 4);
  if (n <= 24) return distributeGroups(n, 6);
  return distributeGroups(n, 8);
}

function distributeGroups(n, numGroups) {
  const base = Math.floor(n / numGroups);
  const extra = n % numGroups;
  const sizes = Array(numGroups).fill(base).map((s, i) => i < extra ? s + 1 : s);
  return { numGroups, sizes };
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function groupLabel(i) {
  return String.fromCharCode(65 + i); // A, B, C, ...
}

// ============================================================
// ROUND-ROBIN (circle method)
// ============================================================
function roundRobinPairs(playerIds) {
  const players = [...playerIds];
  if (players.length % 2 === 1) players.push(null); // BYE
  const n = players.length;
  const rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const round = [];
    for (let i = 0; i < n / 2; i++) {
      const a = players[i];
      const b = players[n - 1 - i];
      if (a !== null && b !== null) round.push([a, b]);
    }
    rounds.push(round);
    // rotate (fix first, rotate rest)
    const fixed = players[0];
    const rest = players.slice(1);
    rest.unshift(rest.pop());
    players.splice(0, players.length, fixed, ...rest);
  }
  return rounds;
}

// ============================================================
// GENERATE GROUP STAGE
// ============================================================
function generateGroupStage() {
  const players = db.prepare('SELECT id FROM players').all();
  if (players.length < 3) throw new Error('Minimaal 3 spelers nodig');

  const tournament = db.prepare('SELECT * FROM tournament WHERE id = 1').get();
  if (tournament.schedule_generated) throw new Error('Schema is al gegenereerd');

  const { numGroups, sizes } = decideGroupStructure(players.length);
  const shuffled = shuffle(players.map(p => p.id));

  const insertGroup = db.prepare('INSERT INTO groups (name) VALUES (?)');
  const insertGroupPlayer = db.prepare('INSERT INTO group_players (group_id, player_id) VALUES (?, ?)');
  const insertMatch = db.prepare(`
    INSERT INTO matches (stage, group_name, round_label, player1_id, player2_id)
    VALUES ('group', ?, ?, ?, ?)
  `);

  const txn = db.transaction(() => {
    let idx = 0;
    for (let g = 0; g < numGroups; g++) {
      const label = groupLabel(g);
      const groupRes = insertGroup.run(label);
      const groupId = groupRes.lastInsertRowid;
      const groupPlayerIds = shuffled.slice(idx, idx + sizes[g]);
      idx += sizes[g];
      groupPlayerIds.forEach(pid => insertGroupPlayer.run(groupId, pid));

      const rounds = roundRobinPairs(groupPlayerIds);
      rounds.forEach((round, rIdx) => {
        round.forEach(([a, b]) => {
          insertMatch.run(label, `Ronde ${rIdx + 1}`, a, b);
        });
      });
    }
    db.prepare('UPDATE tournament SET schedule_generated = 1, status = ? WHERE id = 1')
      .run('group_stage');
  });
  txn();
  return { numGroups, totalPlayers: players.length };
}

// ============================================================
// STANDINGS
// ============================================================
function computeGroupStandings(groupName) {
  const playerRows = db.prepare(`
    SELECT p.id, p.name, p.character FROM players p
    JOIN group_players gp ON gp.player_id = p.id
    JOIN groups g ON g.id = gp.group_id
    WHERE g.name = ?
  `).all(groupName);

  const matches = db.prepare(`
    SELECT * FROM matches WHERE stage = 'group' AND group_name = ?
  `).all(groupName);

  const standings = playerRows.map(p => ({
    player_id: p.id,
    name: p.name,
    character: p.character,
    played: 0, won: 0, lost: 0,
    points_for: 0, points_against: 0, point_diff: 0,
    match_points: 0
  }));
  const byId = Object.fromEntries(standings.map(s => [s.player_id, s]));

  for (const m of matches) {
    if (m.winner_id == null) continue;
    const s1 = byId[m.player1_id], s2 = byId[m.player2_id];
    if (!s1 || !s2) continue;
    s1.played++; s2.played++;
    s1.points_for += m.score1; s1.points_against += m.score2;
    s2.points_for += m.score2; s2.points_against += m.score1;
    if (m.winner_id === m.player1_id) { s1.won++; s2.lost++; s1.match_points += 2; s2.match_points += 1; }
    else                              { s2.won++; s1.lost++; s2.match_points += 2; s1.match_points += 1; }
  }

  standings.forEach(s => { s.point_diff = s.points_for - s.points_against; });
  standings.sort((a, b) =>
    b.match_points - a.match_points ||
    b.point_diff - a.point_diff ||
    b.points_for - a.points_for ||
    a.name.localeCompare(b.name)
  );
  return standings;
}

function getAllGroupStandings() {
  const groups = db.prepare('SELECT name FROM groups ORDER BY name').all();
  return groups.map(g => ({ name: g.name, standings: computeGroupStandings(g.name) }));
}

// ============================================================
// KNOCKOUT STAGE
// ============================================================
function allGroupMatchesPlayed() {
  const row = db.prepare(`
    SELECT COUNT(*) AS total,
           SUM(CASE WHEN winner_id IS NOT NULL THEN 1 ELSE 0 END) AS played
    FROM matches WHERE stage = 'group'
  `).get();
  return row.total > 0 && row.total === row.played;
}

function generateKnockout() {
  const tournament = db.prepare('SELECT * FROM tournament WHERE id = 1').get();
  if (tournament.knockout_generated) throw new Error('Knockout is al gegenereerd');
  if (!allGroupMatchesPlayed()) throw new Error('Niet alle groepswedstrijden zijn gespeeld');

  const allStandings = getAllGroupStandings();
  const numGroups = allStandings.length;

  // Single-group case: top 4 go to semis
  let qualifiers;
  if (numGroups === 1) {
    qualifiers = allStandings[0].standings.slice(0, Math.min(4, allStandings[0].standings.length));
  } else {
    // Top 2 per group
    qualifiers = [];
    allStandings.forEach(g => {
      qualifiers.push({ ...g.standings[0], seed: `${g.name}1` });
      if (g.standings[1]) qualifiers.push({ ...g.standings[1], seed: `${g.name}2` });
    });
  }

  // Determine bracket size (power of 2)
  const bracketSize = Math.pow(2, Math.ceil(Math.log2(qualifiers.length)));
  const byes = bracketSize - qualifiers.length;

  // Seed by standings: first-place finishers get top seeds
  const seeded = [];
  // Group winners first, then runners-up
  if (numGroups > 1) {
    const winners = allStandings.map(g => ({ ...g.standings[0], seed: `${g.name}1` }));
    const runners = allStandings.map(g => g.standings[1] ? { ...g.standings[1], seed: `${g.name}2` } : null).filter(Boolean);
    seeded.push(...winners, ...runners);
  } else {
    qualifiers.forEach((q, i) => seeded.push({ ...q, seed: `#${i + 1}` }));
  }

  // Pad with BYEs
  while (seeded.length < bracketSize) seeded.push(null);

  // Standard bracket pairing: 1v8, 4v5, 3v6, 2v7 for 8; generalised
  const bracketOrder = buildBracketOrder(bracketSize);
  const firstRoundPairs = [];
  for (let i = 0; i < bracketSize; i += 2) {
    firstRoundPairs.push([seeded[bracketOrder[i]], seeded[bracketOrder[i + 1]]]);
  }

  const roundNames = {
    2: ['Finale'],
    4: ['Halve Finale', 'Finale'],
    8: ['Kwartfinale', 'Halve Finale', 'Finale'],
    16: ['1/8 Finale', 'Kwartfinale', 'Halve Finale', 'Finale']
  };
  const numRounds = Math.log2(bracketSize);
  const names = roundNames[bracketSize] || Array.from({ length: numRounds }, (_, i) => `Ronde ${i + 1}`);

  const insertMatch = db.prepare(`
    INSERT INTO matches (stage, round_label, player1_id, player2_id, seed_a, seed_b, score1, score2, winner_id, played_at)
    VALUES ('knockout', ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateNext = db.prepare('UPDATE matches SET next_match_id = ?, next_slot = ? WHERE id = ?');

  const txn = db.transaction(() => {
    // Build all rounds as placeholder matches so we can link them
    const roundMatches = []; // roundMatches[roundIdx] = [matchId, ...]
    for (let r = 0; r < numRounds; r++) {
      const count = bracketSize / Math.pow(2, r + 1);
      const ids = [];
      for (let i = 0; i < count; i++) {
        // For first round, fill players; later rounds stay empty until decided
        let p1 = null, p2 = null, seedA = null, seedB = null, winner = null, s1 = null, s2 = null, playedAt = null;
        if (r === 0) {
          const [a, b] = firstRoundPairs[i];
          p1 = a ? a.player_id : null;
          p2 = b ? b.player_id : null;
          seedA = a ? a.seed : 'BYE';
          seedB = b ? b.seed : 'BYE';
          // Handle BYE: auto-advance
          if (p1 && !p2) { winner = p1; s1 = 0; s2 = 0; playedAt = new Date().toISOString(); }
          else if (!p1 && p2) { winner = p2; s1 = 0; s2 = 0; playedAt = new Date().toISOString(); }
        }
        const res = insertMatch.run(names[r], p1, p2, seedA, seedB, s1, s2, winner, playedAt);
        ids.push(res.lastInsertRowid);
      }
      roundMatches.push(ids);
    }

    // Link each match to its next match
    for (let r = 0; r < numRounds - 1; r++) {
      roundMatches[r].forEach((mid, i) => {
        const nextId = roundMatches[r + 1][Math.floor(i / 2)];
        const slot = (i % 2) + 1;
        updateNext.run(nextId, slot, mid);
      });
    }

    // Advance BYE winners into next round
    const firstRoundIds = roundMatches[0];
    const setNextPlayer = db.prepare(`
      UPDATE matches SET player1_id = CASE WHEN ? = 1 THEN ? ELSE player1_id END,
                         player2_id = CASE WHEN ? = 2 THEN ? ELSE player2_id END
      WHERE id = ?
    `);
    firstRoundIds.forEach(mid => {
      const m = db.prepare('SELECT * FROM matches WHERE id = ?').get(mid);
      if (m.winner_id && m.next_match_id) {
        setNextPlayer.run(m.next_slot, m.winner_id, m.next_slot, m.winner_id, m.next_match_id);
      }
    });

    db.prepare('UPDATE tournament SET knockout_generated = 1, status = ? WHERE id = 1').run('knockout');
  });
  txn();
}

function buildBracketOrder(size) {
  // Returns array of seed indices (0-based) in bracket order for standard seeding
  if (size === 1) return [0];
  const prev = buildBracketOrder(size / 2);
  const result = [];
  prev.forEach(p => { result.push(p, size - 1 - p); });
  return result;
}

// ============================================================
// RECORD RESULT
// ============================================================
function recordResult(matchId, score1, score2) {
  const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId);
  if (!match) throw new Error('Wedstrijd niet gevonden');
  if (!match.player1_id || !match.player2_id) throw new Error('Spelers nog niet bekend voor deze wedstrijd');
  if (score1 === score2) throw new Error('Gelijkspel is niet toegestaan in ping pong');
  if (score1 < 0 || score2 < 0) throw new Error('Scores moeten positief zijn');

  const winner_id = score1 > score2 ? match.player1_id : match.player2_id;

  const txn = db.transaction(() => {
    db.prepare(`
      UPDATE matches SET score1 = ?, score2 = ?, winner_id = ?, played_at = ?
      WHERE id = ?
    `).run(score1, score2, winner_id, new Date().toISOString(), matchId);

    // If knockout, advance winner
    if (match.stage === 'knockout' && match.next_match_id) {
      const slot = match.next_slot;
      if (slot === 1) {
        db.prepare('UPDATE matches SET player1_id = ? WHERE id = ?').run(winner_id, match.next_match_id);
      } else {
        db.prepare('UPDATE matches SET player2_id = ? WHERE id = ?').run(winner_id, match.next_match_id);
      }
    }

    // If this was the finale, mark tournament complete
    if (match.stage === 'knockout' && match.round_label === 'Finale') {
      db.prepare('UPDATE tournament SET status = ? WHERE id = 1').run('completed');
    }
  });
  txn();
}

function getChampion() {
  const final = db.prepare(`
    SELECT m.*, p.name AS winner_name, p.character AS winner_character
    FROM matches m
    LEFT JOIN players p ON p.id = m.winner_id
    WHERE m.stage = 'knockout' AND m.round_label = 'Finale'
  `).get();
  if (!final || !final.winner_id) return null;
  return { name: final.winner_name, character: final.winner_character };
}

module.exports = {
  getCharacters, getCharacter,
  generateGroupStage, generateKnockout,
  getAllGroupStandings, computeGroupStandings,
  recordResult, getChampion,
  allGroupMatchesPlayed
};
