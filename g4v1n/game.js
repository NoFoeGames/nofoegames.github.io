'use strict';
// G4V1N — a falling endless-runner prototype.
// Plain canvas + JS, no build step. Open index.html in a browser.

(() => {
  // ---------------------------------------------------------------------------
  // Tuning — tweak these to change the feel of the game.
  // ---------------------------------------------------------------------------
  const VERSION = 'v1.2';   // shown on the title screen; bump for each itch.io upload

  const CFG = {
    W: 400, H: 700,          // logical screen size (scaled to fit the window)
    wall: 14,                // side wall thickness

    gravity: 2200,           // px/s²
    maxFall: 650,            // terminal velocity
    maxFallFast: 1000,       // terminal velocity while holding ↓
    walkSpeed: 230,          // px/s, on ground and in the air
    dropSpeed: 250,          // initial speed when pressing ↓ to drop through a platform
    jumpSpeed: 150,          // ↑ jump launch speed. A quick tap is a small hop (~10-25px).
    jumpThrust: 800,         // while ↑ is held, upward acceleration (replaces gravity)...
    jumpHoldTime: 0.25,      // ...for up to this long. Full hold reaches ~90px,
                             // high enough to bang your head on the row above.
    bonkStun: 1.0,           // seconds G4V1N is dizzy (no control) after a head bonk
    coyoteTime: 0.08,        // grace period to still jump just after walking off an edge
    jumpBuffer: 0.1,         // ↑ pressed this long before landing still counts

    // Momentum: G4V1N picks up the speed of whatever he stands on gradually,
    // so when a moving platform reverses he keeps sliding the old way for a moment.
    grip: 450,               // px/s² — how fast he matches a platform's speed
    airDrag: 250,            // px/s² — how fast that carried speed fades in the air

    rowGap: 100,             // vertical distance between platform rows (= 1 level)
    rowJitter: 18,           // random vertical offset per row
    platH: 12,
    worldRows: 50,           // a new world (colours + platform type) every this many levels
    cycleRows: 200,          // after this many levels: celebration free-fall, then everything
                             // resets (back to basic platforms) except the scroll speed
    freefallTime: 3.5,       // seconds of celebration free-fall
    loopSpeedUp: 20,         // extra scroll speed (px/s) for each completed loop

    // Platform types
    flimsyTime: 0.5,         // seconds a flimsy platform holds once touched
    deadlyMin: 0.04,         // hot-plate share of platforms at the starting scroll speed...
    deadlyMax: 0.30,         // ...rising to this at top speed
    deadlyMaxWidth: 1.7,     // ...and they grow up to this much wider
    springSpeed: 620,        // launch speed off a springy platform (~85px, like a full jump)
    moveSpeedMin: 40,        // moving platforms: speed range (px/s)
    moveSpeedMax: 120,
    moveRangeMin: 16,        // ...and how far they travel
    moveRangeMax: 170,
    conveyorSpeed: 150,      // travelator belt speed. Set equal to walkSpeed and walking
                             // against the belt exactly cancels out (you stand still).
    iceAccel: 350,           // px/s² — on ice you speed up and slow down this slowly
    trapDelay: 0.35,         // trapdoor opens this long after you land on it...
    trapOpenTime: 1.4,       // ...and stays open this long before shutting again
    fanHeight: 45,           // updraft column above a fan
    fanForce: 4000,          // upward push in the column (gravity is 2200)
    fanMaxUp: 160,           // max upward speed from a fan
    glassBreakFall: 220,     // landing on glass after falling further than this shatters it

    // Walls: some platforms sit flush against a wall, so hugging the edge isn't a free drop...
    ledgeChance: 0.3,        // chance a platform is pushed flush against a wall
    ledgeDeadlyChance: 0.45, // ...higher for hot plates, so a blind dive down the edge is a gamble

    // Filippo the Hippo
    hippoFromLevel: 50,      // he starts turning up from this level (world 2 of the first loop)
    hippoChance: 0.12,       // chance per row that he's standing on a platform (only ever one at a time)
    hippoRange: 60,          // get this close (horizontally) and he'll turn round and fart
    fartWindup: 0.35,        // seconds of warning (he puffs up) before the fart
    fartRadius: 48,          // size of the stink cloud that stuns you
    fartStun: 2,             // seconds stunned
    fartPush: 180,           // knock-back speed away from him
    hippoCooldown: 3,        // seconds before he can fart again

    // Power-ups
    powerupChance: 0.08,     // chance per row of a power-up floating above a platform
    slowFactor: 0.5,         // world speed while slowed (G4V1N himself is unaffected)
    chuteFall: 110,          // fall speed with the parachute open (px/s)
    maxLives: 3,             // most extra lives you can hold
    rebootInvuln: 2,         // seconds of protection after an extra life is used

    scrollStart: 60,         // screen scroll speed at the start (px/s)
    scrollRamp: 1.5,         // px/s gained per second survived
    scrollMax: 260,          // scroll speed cap (px/s), raised by loopSpeedUp each loop

    spikeStart: 26,          // ceiling spike length at start (px)
    spikeMax: 110,
    spikeRamp: 1.1,          // px gained per second survived

    hudH: 40,                // HUD bar at the bottom
    followLine: 0.6,         // camera chases the player so they never go below this fraction
    difficultyRows: 200,     // platform mix reaches max difficulty this many levels into a loop
  };
  const { W, H } = CFG;
  const WORLDS_PER_LOOP = Math.round(CFG.cycleRows / CFG.worldRows);

  const ROBOT_GREEN = '#6fdc7c';
  const ROBOT_DARK = '#3f9a4e';
  const FACE_DARK = '#123018';

  // G4V1N appearance options (drawPlayer checks these; DEFAULT_LOOK switches them on)
  const ROBOT_FEATURES = [
    ['torso', 'boxy torso + chest light'],
    ['joints', 'jointed limbs, clamps, boots'],
    ['ledFace', 'LED face on a visor (blinks)'],
    ['antenna', 'blinking antenna light'],
    ['rivets', 'rivets and ear bolts'],
    ['stiffWalk', 'stiff servo-style walk'],
    ['thrusters', 'thruster puffs on jumps'],
    ['sparks', 'sparks on hard landings'],
    ['servo', 'servo whirr when walking'],
  ];
  // G4V1N's look
  const DEFAULT_LOOK = ['torso', 'ledFace', 'antenna', 'rivets', 'thrusters', 'sparks', 'servo'];
  const RS = Object.fromEntries(ROBOT_FEATURES.map(([k]) => [k, DEFAULT_LOOK.includes(k)]));


  // Power-ups: time = seconds it lasts (extra life is permanent until used).
  const POWERUPS = {
    shield: { label: 'shield',     color: '#5ac8ff', time: 5, weight: 1 },
    slow:   { label: 'slow-mo',    color: '#ffd84a', time: 5, weight: 1 },
    magnet: { label: 'magnet',     color: '#ff5a6e', time: 6, weight: 1 },
    chute:  { label: 'parachute',  color: '#ffa53d', time: 5, weight: 1 },
    drill:  { label: 'drill',      color: '#d6dbe6', time: 5, weight: 1 },
    life:   { label: 'extra life', color: ROBOT_GREEN,      weight: 0.35 },
  };
  const POWERUP_TYPES = Object.keys(POWERUPS);

  // Worlds — every CFG.worldRows levels the colours change and a new platform type appears.
  // World 0 (The Shaft) starts every loop; the others come in random order, and ones you
  // haven't seen yet this run get priority.
  const WORLDS = [
    { name: 'THE SHAFT',       intro: 'Fall fast. Mind the hot plates.',
      bgTop: [20, 27, 43], bgBot: [11, 15, 24], line: [120, 150, 200], wall: [35, 44, 61], wallLine: [49, 61, 84] },
    { name: 'BOUNCE WORKS',    intro: 'New: springy platforms', newType: 'spring',
      bgTop: [38, 18, 54], bgBot: [14, 8, 24], line: [190, 120, 255], wall: [54, 30, 74], wallLine: [82, 48, 112] },
    { name: 'SHIFTING HALLS',  intro: 'New: moving platforms', newType: 'moving',
      bgTop: [54, 26, 14], bgBot: [20, 9, 6], line: [255, 150, 90], wall: [72, 38, 22], wallLine: [106, 56, 30] },
    { name: 'CONVEYOR DEPTHS', intro: 'New: travelators', newType: 'conveyor',
      bgTop: [30, 40, 16], bgBot: [11, 15, 6], line: [190, 230, 110], wall: [44, 58, 24], wallLine: [66, 86, 34] },
    { name: 'FROST VAULT',     intro: 'New: slippery ice', newType: 'ice',
      bgTop: [30, 48, 72], bgBot: [10, 18, 32], line: [200, 235, 255], wall: [44, 66, 92], wallLine: [70, 100, 132] },
    { name: 'THE DROP ZONE',   intro: 'New: trapdoors', newType: 'trapdoor',
      bgTop: [46, 40, 12], bgBot: [17, 14, 4], line: [240, 210, 80], wall: [64, 56, 20], wallLine: [98, 86, 30] },
    { name: 'WIND TUNNEL',     intro: 'New: fans (updrafts lift you)', newType: 'fan',
      bgTop: [14, 46, 42], bgBot: [5, 18, 16], line: [130, 255, 210], wall: [22, 66, 60], wallLine: [36, 98, 88] },
    { name: 'CRYSTAL CAVERN',  intro: 'New: glass (cracks, then shatters)', newType: 'glass',
      bgTop: [48, 16, 42], bgBot: [18, 6, 16], line: [255, 140, 220], wall: [66, 26, 60], wallLine: [100, 40, 90] },
  ];
  const SPECIAL_WORLDS = WORLDS.map((_, i) => i).filter(i => i > 0);
  // How common each special platform type is once its world has been reached this loop
  const SPECIAL_WEIGHTS = { spring: 0.12, moving: 0.14, conveyor: 0.16, ice: 0.16, trapdoor: 0.12, fan: 0.1, glass: 0.14 };

  // World record (highscore.js): shown only once a server URL is set up there
  const HS = window.HIGHSCORE || { online: false, record: 0, submit() { return false; }, refresh() {} };

  const SFX = window.SFX || { play() {}, wind() {}, toggleMute() {}, muted: true };


  // ---------------------------------------------------------------------------
  // Canvas / scaling
  // ---------------------------------------------------------------------------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let viewScale = 1, dpr = 1;
  function resize() {
    dpr = window.devicePixelRatio || 1;
    viewScale = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.style.width = W * viewScale + 'px';
    canvas.style.height = H * viewScale + 'px';
    canvas.width = Math.round(W * viewScale * dpr);
    canvas.height = Math.round(H * viewScale * dpr);
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------
  const keys = {}, pressed = {};
  const GAME_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', ' ', 'Enter'];
  addEventListener('keydown', e => {
    if (GAME_KEYS.includes(e.key)) e.preventDefault();
    if (!e.repeat) pressed[e.key.toLowerCase()] = true;
    keys[e.key] = true;
  });
  addEventListener('keyup', e => { keys[e.key] = false; });
  // Pause whenever the game loses focus or goes into the background (tab switch, phone
  // app switch, screen lock), so nobody comes back to find G4V1N already crushed
  function autoPause() {
    for (const k in keys) keys[k] = false;
    touches.clear(); refreshTouches();   // a finger held down when the app was left
    if (state === 'play') state = 'paused';
  }
  addEventListener('blur', autoPause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });
  addEventListener('pagehide', autoPause);
  const startPressed = () => pressed[' '] || pressed['enter'];

  // ---------------------------------------------------------------------------
  // Touch (phones and tablets)
  //   drag left/right = move (the further you drag, the faster)
  //   swipe up = jump (keep the finger down to jump higher) · swipe down = fall through
  //   (keep it down to fall faster). You can swipe again without lifting your finger.
  // ---------------------------------------------------------------------------
  // Which instructions to show: a finger-first device starts in touch mode; after that,
  // whichever kind of input was used last wins (e.g. a tablet with a keyboard attached).
  let inputMode = window.matchMedia && matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
  addEventListener('keydown', () => { inputMode = 'keys'; });

  const SWIPE = 24;                           // game pixels of mostly-vertical movement = a swipe
  const SWIPE_MIN_JUMP = 0.15;                // a quick flick up still jumps as if ↑ were held this long (~45px)
  let swipeUpT = 0;
  const virt = { up: false, down: false };    // "keys" held by fingers
  const touches = new Map();                  // pointerId → { startX, x, ax, ay, gesture }
  let dragAxis = 0;

  const toGame = e => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
  };
  function refreshTouches() {
    virt.up = virt.down = false;
    dragAxis = 0;
    for (const t of touches.values()) {
      if (t.gesture === 'up') virt.up = true;
      if (t.gesture === 'down') virt.down = true;
      const dx = t.x - t.startX;
      if (Math.abs(dx) > 6) dragAxis = clamp((dx - Math.sign(dx) * 6) / 40, -1, 1);
    }
  }

  canvas.addEventListener('pointerdown', e => {
    window.focus();
    const finger = e.pointerType !== 'mouse';
    if (finger) { inputMode = 'touch'; e.preventDefault(); }
    if (finger && state === 'play' && player) {
      const g = toGame(e);
      touches.set(e.pointerId, { startX: g.x, x: g.x, ax: g.x, ay: g.y, gesture: null });
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      return;
    }
    // A mouse click on the title only gives the game keyboard focus (e.g. inside an itch.io
    // frame); a tap there starts the game when the finger lifts.
    if (state === 'title') return;
    pressed[' '] = true;   // retry after death, resume from pause
  });
  canvas.addEventListener('pointermove', e => {
    const t = touches.get(e.pointerId);
    if (!t) return;
    const g = toGame(e);
    t.x = g.x;
    // Swipe: enough vertical travel since the last swipe point, and mostly vertical
    const dy = g.y - t.ay, dx = g.x - t.ax;
    if (Math.abs(dy) >= SWIPE && Math.abs(dy) > Math.abs(dx) * 1.2) {
      t.gesture = dy < 0 ? 'up' : 'down';
      pressed[t.gesture === 'up' ? 'arrowup' : 'arrowdown'] = true;
      if (t.gesture === 'up') swipeUpT = SWIPE_MIN_JUMP;
      t.ax = g.x; t.ay = g.y;
    }
    refreshTouches();
  });
  const endTouch = e => { if (touches.delete(e.pointerId)) refreshTouches(); };
  canvas.addEventListener('pointerup', e => {
    endTouch(e);
    if (state === 'title' && e.pointerType !== 'mouse') pressed[' '] = true;
  });
  canvas.addEventListener('pointercancel', endTouch);

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const approach = (v, target, step) => v < target ? Math.min(target, v + step) : Math.max(target, v - step);
  const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const PAL_KEYS = ['bgTop', 'bgBot', 'line', 'wall', 'wallLine'];
  const mixPal = (a, b, t) => Object.fromEntries(PAL_KEYS.map(k => [k, a[k].map((v, i) => lerp(v, b[k][i], t))]));
  const shuffle = arr => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  function weightedPick(entries) {
    const total = entries.reduce((s, e) => s + e[1], 0);
    let r = Math.random() * total;
    for (const [k, w] of entries) { if (r < w) return k; r -= w; }
    return entries[0][0];
  }

  // ---------------------------------------------------------------------------
  // Game state
  // ---------------------------------------------------------------------------
  let state = 'title'; // title | play | paused | dead
  let player, platforms, items, particles, camY, time, score, spikeLen, nextRowY, rowIndex;
  let shake = 0, deathCause = '', deadT = 0, newBest = false, newRecord = false;
  let slowT = 0, worldRate = 1;
  let speedLevel = 0;         // 0 at starting scroll speed → 1 at scrollMax
  let loop = 1, loopStart = 0, spikeTime = 0, freefall = 0, awaitLanding = false;
  let worldOrder = [0, 1, 2, 3, 4];
  let hippos = [], hippoIntroShown = false;
  const seenWorlds = new Set();
  let curWorld = 0, palFrom = WORLDS[0], palTo = WORLDS[0], palT = 1, banner = null;

  const BEST_KEY = 'g4v1n.best.v2'; // new key = bests from before the release rules (200-level loop) don't count
  let best = 0;
  try { best = +localStorage.getItem(BEST_KEY) || 0; } catch { /* storage unavailable */ }

  // Choose this loop's worlds: The Shaft, then special worlds not yet seen this run
  // (in random order), topped up with already-seen ones if needed.
  function pickLoopOrder() {
    const fresh = shuffle(SPECIAL_WORLDS.filter(i => !seenWorlds.has(i)));
    const seen = shuffle(SPECIAL_WORLDS.filter(i => seenWorlds.has(i)));
    const chosen = [...fresh, ...seen];
    worldOrder = [0, ...chosen.slice(0, WORLDS_PER_LOOP - 1)];
  }

  const worldAt = row => Math.floor((row - loopStart) / CFG.worldRows);
  const worldInfo = i => i >= 0 && i < worldOrder.length
    ? WORLDS[worldOrder[i]]
    : { ...WORLDS[worldOrder[Math.abs(i) % worldOrder.length]], name: `DEPTH ${i + 1}`, intro: 'Everything at once', newType: undefined };
  // Platform types unlocked by world i of this loop (each world adds its own new type)
  const unlockedTypes = i => new Set(worldOrder.slice(0, Math.min(i, worldOrder.length - 1) + 1)
    .map(k => WORLDS[k].newType).filter(Boolean));

  function mkPlat(o) {
    return {
      x: 0, y: 0, w: 100, type: 'solid', row: 0,
      timer: 0, triggered: false, gone: false, vx: 0, squash: 0, phase: 0, dir: 0,
      open: false, openAmt: 0, cracked: false, cracks: null,
      ...o,
      minX: o.minX ?? o.x, maxX: o.maxX ?? o.x, span: o.span ?? o.w,
    };
  }

  function reset() {
    const startRow = 0;
    camY = 0; time = 0; score = 0; spikeLen = CFG.spikeStart; shake = 0;
    platforms = []; items = []; particles = []; newBest = false; newRecord = false;
    hippos = []; hippoIntroShown = false;
    slowT = 0; worldRate = 1;
    loop = 1; loopStart = 0; spikeTime = 0; freefall = 0; awaitLanding = false;
    seenWorlds.clear();
    pickLoopOrder();
    const startY = 260;
    platforms.push(mkPlat({ x: W / 2 - 70, y: startY, w: 140, row: startRow }));
    nextRowY = startY + CFG.rowGap;
    rowIndex = startRow + 1;
    player = {
      x: W / 2 - 10, y: startY - 34, w: 20, h: 34,
      vx: 0, vy: 0, carry: 0, face: 1, walkDir: 0,
      ground: platforms[0], ignore: null,
      coyote: 0, jumpBuf: 0, jumpHold: 0, stun: 0,
      shield: 0, magnet: 0, chute: 0, drill: 0, invuln: 0, lives: 0, clangT: 0,
      chuteOpen: false, drilling: false,
      fallStart: startY - 34, stepT: 0, stepAlt: false,
      anim: 'stand', animT: 0, startY, rowOffset: startRow,
    };
    curWorld = Math.max(0, worldAt(startRow));
    for (let i = 0; i <= curWorld && i < worldOrder.length; i++) seenWorlds.add(worldOrder[i]);
    palFrom = palTo = worldInfo(curWorld);
    palT = 1;
    banner = null;
    generate();
  }

  function startGame() {
    touches.clear(); refreshTouches(); swipeUpT = 0;
    reset();
    state = 'play';
    showBanner(curWorld);
  }

  function showBanner(w) {
    const info = worldInfo(w);
    banner = { t: 0, title: loop > 1 ? `LOOP ${loop} · WORLD ${w + 1}` : `WORLD ${w + 1}`, name: info.name, sub: info.intro };
  }

  function enterWorld(w) {
    palFrom = currentPalette();
    palTo = worldInfo(w);
    palT = 0;
    curWorld = w;
    if (w < worldOrder.length) seenWorlds.add(worldOrder[w]);
    showBanner(w);
    if (!window.MUSIC || !MUSIC.enabled) SFX.play('world'); // the music changes key instead
  }

  const currentPalette = () => mixPal(palFrom, palTo, palT * palT * (3 - 2 * palT));

  // ---------------------------------------------------------------------------
  // Level generation
  // ---------------------------------------------------------------------------
  function generate() {
    while (nextRowY < camY + H + 150) {
      makeRow(nextRowY + rand(-CFG.rowJitter, CFG.rowJitter), rowIndex++);
      nextRowY += CFG.rowGap;
    }
  }

  function pickType(row, d) {
    const w = worldAt(row);
    const has = unlockedTypes(w);
    // Special types first so they always get their share.
    const weights = Object.entries(SPECIAL_WEIGHTS).filter(([t]) => has.has(t)).map(([t, p]) => [t, p]);
    // Hot plates get steadily more common as the scroll speeds up (they don't reset each loop)
    weights.push(['deadly', lerp(CFG.deadlyMin, CFG.deadlyMax, speedLevel)], ['flimsy', lerp(0.12, 0.3, d)]);
    // For the first 10 levels of a world, show off its new platform type.
    const newType = worldInfo(w).newType;
    if (newType && (row - loopStart) % CFG.worldRows < 10) {
      for (const e of weights) if (e[0] === newType) e[1] *= 3;
    }
    // Always leave at least 15% plain solid platforms.
    const total = weights.reduce((s, e) => s + e[1], 0);
    const scale = total > 0.85 ? 0.85 / total : 1;
    let r = Math.random();
    for (const [type, p] of weights) {
      if (r < p * scale) return type;
      r -= p * scale;
    }
    return 'solid';
  }

  const WIDTH_SCALE = { spring: 0.7, fan: 0.65 };

  function makeRow(y, row) {
    const d = clamp((row - loopStart) / CFG.difficultyRows, 0, 1); // 0 = easy, 1 = hardest
    const count = Math.random() < lerp(0.25, 0.55, d) ? 1 : (Math.random() < 0.6 ? 2 : 3);
    const made = [];
    for (let i = 0; i < count; i++) {
      const type = pickType(row, d);
      const w = rand(lerp(85, 50, d), lerp(130, 85, d)) *
        (type === 'deadly' ? lerp(1, CFG.deadlyMaxWidth, speedLevel) : (WIDTH_SCALE[type] || 1));
      const range = type === 'moving' ? rand(CFG.moveRangeMin, CFG.moveRangeMax) : 0;
      const span = w + range; // horizontal space it can ever occupy
      if (span > W - 2 * CFG.wall) continue;
      // Some platforms are ledges, flush against a wall, so hugging the edge isn't a free drop
      const side = type !== 'moving' &&
        Math.random() < (type === 'deadly' ? CFG.ledgeDeadlyChance : CFG.ledgeChance)
        ? (Math.random() < 0.5 ? -1 : 1) : 0;
      let x = 0, ok = false;
      for (let tries = 0; tries < 12 && !ok; tries++) {
        x = side && tries < 3 ? (side < 0 ? CFG.wall : W - CFG.wall - span) : rand(CFG.wall, W - CFG.wall - span);
        ok = made.every(m => x + span + 40 < m.minX || x > m.minX + m.span + 40);
      }
      if (!ok) continue;
      const pl = mkPlat({ x, minX: x, maxX: x + range, y, w, span, type, row });
      if (type === 'moving') {
        pl.x = rand(pl.minX, pl.maxX);
        pl.vx = rand(CFG.moveSpeedMin, CFG.moveSpeedMax) * (Math.random() < 0.5 ? -1 : 1);
      }
      if (type === 'conveyor') pl.dir = Math.random() < 0.5 ? 1 : -1; // 1 = clockwise (top moves right)
      if (type === 'fan') pl.phase = rand(0, 10);
      made.push(pl);
    }
    // Never a row of only deadly platforms.
    if (made.length && made.every(m => m.type === 'deadly')) {
      made[0].type = Math.random() < 0.5 ? 'flimsy' : 'solid';
    }
    platforms.push(...made);

    // Power-ups float above a plain solid platform now and then.
    if (row > 5 && Math.random() < CFG.powerupChance) {
      const host = made.find(m => m.type === 'solid');
      if (host) {
        items.push({ type: weightedPick(POWERUP_TYPES.map(t => [t, POWERUPS[t].weight])),
          x: host.x + host.w / 2, y: host.y - 24, t: rand(0, 6) });
      }
    }

    // Filippo the Hippo: from level hippoFromLevel, and only one at a
    // time — another can't appear until the current one has scrolled away (or fallen)
    if ((row >= CFG.hippoFromLevel || loop >= 2) && row - loopStart > 3 &&
        !hippos.some(hp => !hp.falling) &&
        Math.random() < CFG.hippoChance) {
      const host = made.find(m => m.type === 'solid' && m.w >= 70 &&
        !items.some(it => it.x > m.x && it.x < m.x + m.w && Math.abs(it.y - (m.y - 24)) < 1));
      if (host) {
        hippos.push({ plat: host, x: host.x + host.w / 2, y: host.y, dir: Math.random() < 0.5 ? -1 : 1,
          state: 'idle', t: 0, next: rand(0.5, 2), cool: 0, vy: 0, falling: false });
      }
    }
  }

  // Deadly platforms have spikes top and bottom, so their hit edges stick out further.
  const surfaceY = pl => pl.type === 'deadly' ? pl.y - 6 : pl.y;
  const undersideY = pl => pl.y + CFG.platH + (pl.type === 'deadly' ? 6 : 0);
  // Can it be collided with right now? (open trapdoors can't)
  const solidNow = pl => !pl.gone && !pl.open;
  // How fast the top of a platform is moving sideways.
  const surfaceVx = pl =>
    pl.type === 'moving' ? pl.vx * worldRate
    : pl.type === 'conveyor' ? pl.dir * CFG.conveyorSpeed * worldRate
    : 0;

  function grantPowerup(type) {
    const p = player;
    if (type === 'life') p.lives = Math.min(CFG.maxLives, p.lives + 1);
    else if (type === 'slow') slowT = POWERUPS.slow.time;
    else p[type] = POWERUPS[type].time;
    SFX.play('powerup');
    sparkle(p.x + p.w / 2, p.y + p.h / 2, POWERUPS[type].color);
  }

  // ---------------------------------------------------------------------------
  // Update
  // ---------------------------------------------------------------------------
  function update(dt) {
    updateParticles(dt);
    if (shake > 0) shake = Math.max(0, shake - dt);
    if (palT < 1) palT = Math.min(1, palT + dt / 1.5);
    if (banner) { banner.t += dt; if (banner.t > 3.2) banner = null; }

    if (pressed['s']) SFX.toggleMute();
    if (pressed['m'] && window.MUSIC) MUSIC.toggle();
    if (state !== 'play') SFX.wind(0);

    if (state === 'title') {
      if (startPressed()) startGame();
      return;
    }
    if (state === 'dead') {
      deadT += dt;
      if (deadT > 0.6 && startPressed()) startGame();
      return;
    }
    if (state === 'paused') {
      if (pressed['p'] || startPressed()) state = 'play';
      return;
    }
    if (pressed['p']) { state = 'paused'; return; }
    if (pressed['escape']) { reset(); state = 'title'; return; }

    const p = player;

    // Slow-down power-up: the world runs at half speed, G4V1N doesn't
    if (slowT > 0) slowT = Math.max(0, slowT - dt);
    worldRate = slowT > 0 ? CFG.slowFactor : 1;

    // Scroll speed keeps rising across loops; spikes reset each loop.
    time += dt * worldRate;
    if (freefall <= 0) spikeTime += dt * worldRate;
    const loopBonus = (loop - 1) * CFG.loopSpeedUp;
    const scroll = Math.min(CFG.scrollMax + loopBonus, CFG.scrollStart + CFG.scrollRamp * time + loopBonus);
    speedLevel = clamp((scroll - CFG.scrollStart) / (CFG.scrollMax - CFG.scrollStart), 0, 1);
    const spikeTarget = freefall > 0 ? CFG.spikeStart
      : Math.min(CFG.spikeMax, CFG.spikeStart + CFG.spikeRamp * spikeTime);
    spikeLen = approach(spikeLen, spikeTarget, 80 * dt); // retracts smoothly during the celebration

    // Loop-end celebration free-fall
    if (freefall > 0) {
      freefall -= dt;
      if (Math.random() < 0.5) confetti();
      if (freefall <= 0) endFreefall();
    }

    // Power-up timers
    if (p.clangT > 0) p.clangT -= dt;
    for (const k of ['magnet', 'chute', 'drill', 'invuln', 'stinky', 'landT']) if (p[k] > 0) p[k] = Math.max(0, p[k] - dt);
    if (p.shield > 0) {
      p.shield = Math.max(0, p.shield - dt);
      if (p.shield === 0) {
        SFX.play('shieldOff');
        if (p.ground && p.ground.type === 'deadly' && p.invuln <= 0) return die('Shield ran out on a hot plate');
      }
    }
    const protectedNow = p.shield > 0 || p.invuln > 0;

    // Platform behaviour
    for (const pl of platforms) {
      if (pl.gone) continue;
      switch (pl.type) {
        case 'moving':
          pl.x += pl.vx * worldRate * dt;
          if (pl.x < pl.minX) { pl.x = pl.minX; pl.vx = Math.abs(pl.vx); }
          else if (pl.x > pl.maxX) { pl.x = pl.maxX; pl.vx = -Math.abs(pl.vx); }
          break;
        case 'conveyor':
          pl.phase += pl.dir * CFG.conveyorSpeed * worldRate * dt;
          break;
        case 'fan':
          pl.phase += dt * worldRate;
          break;
        case 'flimsy':
          if (pl.triggered) { pl.timer += dt; if (pl.timer >= CFG.flimsyTime) crumble(pl); }
          break;
        case 'trapdoor':
          if (pl.triggered && !pl.open) {
            pl.timer += dt;
            if (pl.timer >= CFG.trapDelay) {
              pl.open = true; pl.timer = 0;
              SFX.play('trapdoor');
              if (p.ground === pl) p.ground = null;
            }
          } else if (pl.open) {
            pl.timer += dt;
            if (pl.timer >= CFG.trapOpenTime) { pl.open = false; pl.triggered = false; pl.timer = 0; }
          }
          pl.openAmt = approach(pl.openAmt, pl.open ? 1 : 0, dt * 7);
          break;
      }
      if (pl.squash > 0) pl.squash = Math.max(0, pl.squash - dt);
    }

    // Dizzy after a head bonk: all controls are ignored until it wears off
    const stunned = p.stun > 0;
    if (stunned) p.stun = Math.max(0, p.stun - dt);
    if (swipeUpT > 0) swipeUpT -= dt;
    const held = k => !stunned && !!(keys[k] ||
      (k === 'ArrowUp' && (virt.up || swipeUpT > 0)) || (k === 'ArrowDown' && virt.down));
    const tapped = k => !stunned && !!pressed[k];
    const magnet = p.magnet > 0;

    // Horizontal movement (on ice you speed up and slow down gradually)
    // Horizontal: arrow keys, else a finger drag (analogue: -1 … 1)
    let axis = (held('ArrowRight') ? 1 : 0) - (held('ArrowLeft') ? 1 : 0);
    if (!axis && !stunned) axis = dragAxis;
    const dir = Math.abs(axis) > 0.05 ? Math.sign(axis) : 0;
    p.walkDir = dir;
    if (dir) p.face = dir;
    const onIce = p.ground && p.ground.type === 'ice' && !magnet;
    p.vx = onIce ? approach(p.vx, axis * CFG.walkSpeed, CFG.iceAccel * dt) : axis * CFG.walkSpeed;

    // ↓ while standing: drop through the platform (or smash it with the drill)
    if (tapped('arrowdown') && p.ground) {
      const g = p.ground;
      p.ground = null;
      if (p.drill > 0) smash(g);
      else p.ignore = g;
      p.vy = CFG.dropSpeed;
      p.coyote = 0;
    }

    // Still supported? (walk off the edge once your feet are past it)
    if (p.ground) {
      const g = p.ground;
      if (!solidNow(g) || p.x + p.w - 6 < g.x || p.x + 6 > g.x + g.w) {
        p.ground = null;
      }
    }

    // A fan lifts you off it (unless magnet boots hold you down, you're dizzy, or holding ↓)
    if (p.ground && p.ground.type === 'fan' && !magnet && !stunned && !held('ArrowDown')) {
      p.ground = null;
      p.vy = -40;
    }

    // ↑ jump (with a little coyote time and input buffering so it feels fair)
    if (p.ground) p.coyote = CFG.coyoteTime;
    p.jumpBuf = tapped('arrowup') ? CFG.jumpBuffer : stunned ? 0 : Math.max(0, p.jumpBuf - dt);
    if (p.jumpBuf > 0 && (p.ground || p.coyote > 0)) {
      p.ground = null;
      p.vy = -CFG.jumpSpeed;
      p.jumpHold = CFG.jumpHoldTime;
      p.jumpBuf = 0;
      p.coyote = 0;
      SFX.play('jump');
    }
    if (!p.ground) p.coyote = Math.max(0, p.coyote - dt);

    // Momentum carried from moving platforms / travelators.
    // Magnet boots lock you to moving platforms and stop belts dragging you.
    if (p.ground) {
      if (magnet) p.carry = p.ground.type === 'moving' ? surfaceVx(p.ground) : 0;
      else p.carry = approach(p.carry, surfaceVx(p.ground), CFG.grip * dt);
    } else {
      p.carry = approach(p.carry, 0, CFG.airDrag * dt);
    }

    const prevBottom = p.y + p.h;
    const nx = p.x + (p.vx + p.carry) * dt;
    p.x = clamp(nx, CFG.wall, W - CFG.wall - p.w);
    if (p.x !== nx) { p.carry = 0; if (onIce) p.vx = 0; }

    p.chuteOpen = false;
    p.drilling = false;
    if (p.ground) {
      p.y = surfaceY(p.ground) - p.h;
      p.vy = 0;
    } else {
      // While ↑ is held (up to jumpHoldTime) thrust keeps speeding the robot upward,
      // so height builds slowly at first and quick taps stay small.
      // Letting go, or running out of hold time, hands control back to gravity.
      if (p.jumpHold > 0 && held('ArrowUp') && p.vy < 0) {
        p.jumpHold -= dt;
        p.vy -= CFG.jumpThrust * dt;
      } else {
        p.jumpHold = 0;
        const maxF = held('ArrowDown') ? CFG.maxFallFast : CFG.maxFall;
        p.vy = Math.min(maxF, p.vy + CFG.gravity * dt);
      }
      // Parachute: slow, steerable fall. Hold ↓ to collapse it.
      p.chuteOpen = p.chute > 0 && !held('ArrowDown');
      if (p.chuteOpen && p.vy > CFG.chuteFall) p.vy = approach(p.vy, CFG.chuteFall, 3000 * dt);
      // Drill: hold ↓ to spin and smash through whatever you hit
      p.drilling = p.drill > 0 && held('ArrowDown');
      // Fan updrafts
      if (!stunned && !held('ArrowDown')) {
        const cx = p.x + p.w / 2, feet = p.y + p.h;
        for (const pl of platforms) {
          if (pl.type === 'fan' && !pl.gone && cx > pl.x && cx < pl.x + pl.w &&
              feet > pl.y - CFG.fanHeight && feet <= pl.y + 2) {
            p.vy = Math.max(-CFG.fanMaxUp, p.vy - CFG.fanForce * worldRate * dt);
            break;
          }
        }
      }

      const prevTop = p.y;
      p.y += p.vy * dt;
      const bottom = p.y + p.h;

      // Head hits the underside of a platform while rising
      if (p.vy < 0) {
        let roof = null;
        for (const pl of platforms) {
          if (!solidNow(pl)) continue;
          const under = undersideY(pl);
          if (prevTop >= under && p.y <= under &&
              p.x + p.w - 4 > pl.x && p.x + 4 < pl.x + pl.w &&
              (!roof || under > undersideY(roof))) {
            roof = pl;
          }
        }
        if (roof) {
          p.y = undersideY(roof);
          if (roof.type === 'deadly' && !protectedNow) return die('Head-butted a hot plate');
          p.vy = 0;
          p.vx = 0;
          p.carry = 0;
          p.jumpHold = 0;
          p.stun = CFG.bonkStun;   // dizzy: drops straight down, no control
          bonk(p.x + p.w / 2, p.y);
          if (roof.type === 'flimsy') roof.triggered = true;
          if (roof.type === 'glass') { if (roof.cracked) shatter(roof); else crack(roof); }
        }
      }

      // Land on the highest platform crossed this step
      let hit = null;
      for (const pl of platforms) {
        if (!solidNow(pl) || pl === p.ignore) continue;
        const top = surfaceY(pl);
        if (prevBottom <= top && bottom >= top &&
            p.x + p.w - 6 > pl.x && p.x + 6 < pl.x + pl.w &&
            (!hit || top < surfaceY(hit))) {
          hit = pl;
        }
      }
      if (hit) {
        awaitLanding = false;
        const fallDist = surfaceY(hit) - p.h - p.fallStart;
        if (p.drilling) {
          smash(hit);                               // drill straight through, keep falling
        } else if (hit.type === 'deadly' && !protectedNow) {
          p.y = surfaceY(hit) - p.h;
          return die('Scorched by a hot plate');
        } else if (hit.type === 'spring' && !stunned && !magnet) {
          // (A dizzy robot doesn't bounce — stops the spring → bonk → spring loop.)
          p.y = hit.y - p.h;
          p.vy = -CFG.springSpeed;
          p.jumpHold = 0;
          hit.squash = 0.25;
          SFX.play('spring');
        } else if (hit.type === 'glass' && (hit.cracked || fallDist > CFG.glassBreakFall)) {
          shatter(hit);                             // falls straight through
          p.vy *= 0.6;
        } else {
          if (hit.type === 'spring') hit.squash = 0.12;
          if (hit.type === 'glass') crack(hit);
          if ((hit.type === 'flimsy' || hit.type === 'trapdoor') && !hit.triggered) hit.triggered = true;
          p.ground = hit;
          p.y = surfaceY(hit) - p.h;
          p.vy = 0;
          if (!onIce && hit.type !== 'ice') p.vx = axis * CFG.walkSpeed;
          // Landing thud: loudness depends on how far you fell (a full screen = loudest)
          SFX.play('land', clamp(fallDist / (H * 0.7), 0, 1));
          if (fallDist > 150) p.landT = 0.25;      // hard landing (sparks, if that look is on)
        }
      }
      if (p.ignore && p.y > p.ignore.y) p.ignore = null;
    }

    // Power-up pickups
    const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
    for (const it of items) {
      it.t += dt;
      if (!it.taken && Math.hypot(it.x - pcx, it.y - pcy) < 22) {
        it.taken = true;
        grantPowerup(it.type);
      }
    }

    updateHippos(dt, p);

    // Camera always scrolls, and also chases the player down if they fall fast
    camY += scroll * worldRate * dt;
    camY = Math.max(camY, p.y - H * CFG.followLine);

    // Ceiling spikes — a shield bounces you off and forces you into a fall
    if (p.y - camY < spikeLen - 2) {
      if (protectedNow) {
        p.y = camY + spikeLen - 2;
        if (p.ground) { p.ignore = p.ground; p.ground = null; }
        p.vy = Math.max(p.vy, CFG.dropSpeed);
        p.jumpHold = 0;
        if (p.clangT <= 0) {
          SFX.play('shieldHit');
          sparkle(p.x + p.w / 2, p.y, '#5ac8ff');
          p.clangT = 0.3;
        }
      } else {
        return die('Spiked by the ceiling');
      }
    }


    // Score = levels descended (the celebration free-fall doesn't count)
    if (freefall <= 0) {
      score = Math.max(score, p.rowOffset + Math.round((p.y + p.h - p.startY) / CFG.rowGap));
      const w = worldAt(score);
      if (w > curWorld) enterWorld(w);
      if (!awaitLanding && score - loopStart >= CFG.cycleRows) startFreefall();
    }

    // Sounds: footsteps, and wind that builds over a long fall
    if (p.ground && dir !== 0) {
      p.stepT -= dt;
      if (p.stepT <= 0) {
        SFX.play('step', p.stepAlt = !p.stepAlt);
        if (RS.servo && p.stepAlt) SFX.play('servo');
        p.stepT = 0.17;
      }
    } else {
      p.stepT = 0.04;
    }
    // No wind during the celebration (it would drown out the fanfare) or under a parachute
    if (p.ground || p.vy <= 0 || freefall > 0 || p.chuteOpen) p.fallStart = p.y;
    const fallDist = p.y - p.fallStart;
    SFX.wind(clamp((fallDist - 60) / (H - 60), 0, 1)); // silent for short drops, full after a screen

    // Animation state
    const anim = p.stun > 0 ? 'dizzy'
      : p.drilling ? 'drill'
      : !p.ground ? (p.chuteOpen && p.vy >= 0 ? 'chute' : p.vy < 0 ? 'jump' : 'fall')
      : (dir ? 'walk' : 'stand');
    if (anim !== p.anim) { p.anim = anim; p.animT = 0; }
    p.animT += dt;

    // Recycle platforms / items, spawn new rows
    platforms = platforms.filter(pl => !pl.gone && pl.y > camY - 60);
    items = items.filter(it => !it.taken && it.y > camY - 40);
    hippos = hippos.filter(hp => hp.y > camY - 80 && hp.y < camY + H + 600);
    if (freefall <= 0) generate();
  }

  // Filippo the Hippo: wanders his platform; get too close and he turns round and farts on you.
  function updateHippos(dt, p) {
    const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2, feet = p.y + p.h;
    for (const hp of hippos) {
      hp.t += dt;
      if (hp.cool > 0) hp.cool -= dt;
      if (!hp.falling && hp.plat.gone) { hp.falling = true; hp.vy = -120; }
      if (hp.falling) { hp.vy += CFG.gravity * dt; hp.y += hp.vy * dt; continue; }
      const pl = hp.plat;
      hp.y = pl.y;
      // First sighting this run: introduce him
      if (!hippoIntroShown && hp.y < camY + H * 0.75) {
        hippoIntroShown = true;
        banner = { t: 0, title: 'WATCH OUT!', name: 'FILIPPO THE HIPPO', sub: "G4V1N's naughty friend. Don't get too close..." };
      }
      switch (hp.state) {
        case 'walk':
          hp.x += hp.dir * 22 * worldRate * dt;
          if (hp.x < pl.x + 18) { hp.x = pl.x + 18; hp.dir = 1; }
          if (hp.x > pl.x + pl.w - 18) { hp.x = pl.x + pl.w - 18; hp.dir = -1; }
          if (hp.t > hp.next) { hp.state = 'idle'; hp.t = 0; hp.next = rand(0.8, 2.2); }
          break;
        case 'idle':
          if (hp.t > hp.next) {
            hp.state = 'walk'; hp.t = 0; hp.next = rand(1.2, 3);
            if (Math.random() < 0.5) hp.dir *= -1;
          }
          break;
        case 'windup':
          if (hp.t >= CFG.fartWindup) {
            hp.state = 'laugh'; hp.t = 0; hp.cool = CFG.hippoCooldown;
            const gx = hp.x - hp.dir * 26, gy = hp.y - 14;   // the cloud comes out of his back end
            SFX.play('fart');
            SFX.play('laugh');
            if (window.MUSIC) MUSIC.event('duck');   // dip the music so the fart is heard
            for (let i = 0; i < 9; i++) {
              particles.push({
                kind: 'gas', float: true, x: gx + rand(-10, 10), y: gy + rand(-8, 8), r: rand(5, 10), grow: rand(25, 45),
                vx: -hp.dir * rand(10, 60), vy: rand(-30, 10), rot: 0, vr: 0, life: rand(0.9, 1.4),
                color: Math.random() < 0.5 ? 'rgba(170,220,90,1)' : 'rgba(200,230,120,1)',
              });
            }
            if (Math.hypot(pcx - gx, pcy - gy) < CFG.fartRadius && !(p.shield > 0 || p.invuln > 0)) {
              p.stun = Math.max(p.stun, CFG.fartStun);
              p.stinky = CFG.fartStun + 0.8;
              p.carry = (pcx < hp.x ? -1 : 1) * CFG.fartPush;
              p.jumpHold = 0;
            }
          }
          break;
        case 'laugh':
          if (hp.t >= 1.4) { hp.state = 'idle'; hp.t = 0; hp.next = rand(0.5, 1.5); }
          break;
      }
      // Too close? He turns his back on you and winds up.
      if ((hp.state === 'walk' || hp.state === 'idle') && hp.cool <= 0 &&
          Math.abs(pcx - hp.x) < CFG.hippoRange && Math.abs(feet - hp.y) < 50) {
        hp.state = 'windup'; hp.t = 0;
        hp.dir = pcx > hp.x ? -1 : 1;
      }
    }
  }

  // Loop end: every platform bursts, G4V1N free-falls while the world flashes.
  function startFreefall() {
    const p = player;
    freefall = CFG.freefallTime;
    for (const pl of platforms) {
      if (pl.gone) continue;
      pl.gone = true;
      for (let x = pl.x; x < pl.x + pl.w; x += 14) {
        particles.push({
          kind: 'spark', x, y: pl.y + 6, w: 4, h: 4,
          vx: rand(-120, 120), vy: rand(-250, 0), rot: 0, vr: 0,
          life: rand(0.5, 1), color: `hsl(${rand(0, 360)},90%,65%)`,
        });
      }
    }
    items = [];
    p.ground = null;
    p.ignore = null;
    banner = { t: 0, title: `LEVEL ${score}!`, name: 'LOOP COMPLETE', sub: 'Everything resets... except the speed' };
    if (!window.MUSIC || !MUSIC.enabled) SFX.play('fanfare'); // the music does the celebration
  }

  function confetti() {
    particles.push({
      kind: 'chunk', x: rand(CFG.wall, W - CFG.wall), y: camY - 10, w: 5, h: 3,
      vx: rand(-40, 40), vy: rand(0, 200), rot: rand(0, 6), vr: rand(-10, 10),
      life: 2, color: `hsl(${rand(0, 360)},90%,65%)`,
    });
  }

  // After the free-fall: new loop, back to basic platforms, fresh worlds (unseen ones first).
  function endFreefall() {
    const p = player;
    loop++;
    loopStart = score + 1;
    spikeTime = 0;
    pickLoopOrder();
    // A wide, safe platform to land on, just below the screen
    const y = camY + H + 40;
    const x = clamp(p.x + p.w / 2 - 100, CFG.wall, W - CFG.wall - 200);
    platforms.push(mkPlat({ x, y, w: 200, row: loopStart }));
    rowIndex = loopStart + 1;
    nextRowY = y + CFG.rowGap;
    p.startY = y - CFG.rowGap;  // landing on that platform = level loopStart
    p.rowOffset = score;
    awaitLanding = true;
    curWorld = -1;
    enterWorld(0);
    if (window.MUSIC) MUSIC.event('resolve');
    generate();
  }

  function crumble(pl) {
    pl.gone = true;
    if (player.ground === pl) player.ground = null;
    SFX.play('crumble');
    debris(pl, '#a8743a', 10);
  }

  function debris(pl, color, step) {
    for (let x = pl.x; x < pl.x + pl.w; x += step) {
      particles.push({
        kind: 'chunk', x: x + 5, y: pl.y + 4, w: step - 1, h: 7,
        vx: rand(-40, 40), vy: rand(-60, 20), rot: 0, vr: rand(-6, 6),
        life: 1.2, color,
      });
    }
  }

  const PLATFORM_COLORS = {
    solid: '#5b6b82', flimsy: '#a8743a', deadly: '#ff3b4e', spring: '#ff7ad9', moving: '#2f8d9a',
    conveyor: '#ffc53d', ice: '#bfe9ff', trapdoor: '#6b6f7a', fan: '#7fe0c4', glass: '#d8f4ff',
  };

  // Drill smash: platform explodes into chunks
  function smash(pl) {
    pl.gone = true;
    if (player.ground === pl) player.ground = null;
    SFX.play('smash');
    shake = Math.max(shake, 0.08);
    for (let x = pl.x; x < pl.x + pl.w; x += 8) {
      particles.push({
        kind: 'chunk', x, y: pl.y + 4, w: 6, h: 5,
        vx: rand(-200, 200), vy: rand(-260, -40), rot: 0, vr: rand(-12, 12),
        life: 0.9, color: PLATFORM_COLORS[pl.type] || '#888',
      });
    }
  }

  function crack(pl) {
    if (pl.cracked) return;
    pl.cracked = true;
    // A few random crack lines radiating from where it was hit
    const cx = clamp(player.x + player.w / 2 - pl.x, 8, pl.w - 8);
    pl.cracks = Array.from({ length: 4 }, () => {
      const pts = [[cx, rand(2, CFG.platH - 2)]];
      for (let i = 0; i < 3; i++) {
        const [lx, ly] = pts[pts.length - 1];
        pts.push([clamp(lx + rand(-14, 14), 1, pl.w - 1), clamp(ly + rand(-5, 5), 1, CFG.platH - 1)]);
      }
      return pts;
    });
    SFX.play('crack');
  }

  function shatter(pl) {
    pl.gone = true;
    if (player.ground === pl) player.ground = null;
    SFX.play('shatter');
    for (let x = pl.x; x < pl.x + pl.w; x += 6) {
      particles.push({
        kind: 'shard', x, y: pl.y + rand(0, CFG.platH), w: rand(3, 7), h: rand(2, 5),
        vx: rand(-120, 120), vy: rand(-150, 50), rot: rand(0, 6), vr: rand(-15, 15),
        life: 1, color: 'rgba(216,244,255,0.85)',
      });
    }
  }

  function sparkle(x, y, color) {
    for (let i = 0; i < 10; i++) {
      particles.push({
        kind: 'spark', x, y, w: 3, h: 3,
        vx: rand(-150, 150), vy: rand(-200, 60), rot: 0, vr: 0,
        life: rand(0.25, 0.5), color,
      });
    }
  }

  function bonk(x, y) {
    SFX.play('bonk');
    for (let i = 0; i < 6; i++) {
      particles.push({
        kind: 'spark', x, y, w: 2, h: 2,
        vx: rand(-120, 120), vy: rand(-40, 60), rot: 0, vr: 0,
        life: rand(0.15, 0.35), color: '#ffffff',
      });
    }
  }

  // Extra life: instead of dying, G4V1N reboots on a rescue platform with brief protection.
  function reboot() {
    const p = player;
    p.lives--;
    const y = camY + H * 0.45;
    const x = clamp(p.x + p.w / 2 - 60, CFG.wall, W - CFG.wall - 120);
    for (const pl of platforms) {
      if (!pl.gone && Math.abs(pl.y - y) < 40 && pl.x < x + 130 && pl.x + pl.w > x - 10) pl.gone = true;
    }
    const rescue = mkPlat({ x, y, w: 120, row: -1 });
    platforms.push(rescue);
    sparkle(p.x + p.w / 2, p.y + p.h / 2, ROBOT_GREEN);
    Object.assign(p, {
      ground: rescue, y: y - p.h, x: x + 50, vy: 0, vx: 0, carry: 0, stun: 0, ignore: null,
      jumpHold: 0, invuln: CFG.rebootInvuln, fallStart: y - p.h,
    });
    sparkle(p.x + p.w / 2, p.y + p.h / 2, ROBOT_GREEN);
    SFX.play('reboot');
    shake = 0.15;
  }

  function die(cause) {
    const p = player;
    if (p.lives > 0) return reboot();
    state = 'dead';
    if (window.MUSIC) MUSIC.event('death');
    deathCause = p.stinky > 0 ? `${cause} (thanks, Filippo!)` : cause;
    deadT = 0;
    shake = 0.35;
    slowT = 0;
    SFX.play('death');
    SFX.wind(0);
    const cx = p.x + p.w / 2;
    const parts = [
      { kind: 'head', x: cx, y: p.y + 6, w: 16, h: 15 },
      { kind: 'line', x: cx, y: p.y + 19, len: 11 },
      { kind: 'line', x: cx - 4, y: p.y + 19, len: 9 },
      { kind: 'line', x: cx + 4, y: p.y + 19, len: 9 },
      { kind: 'line', x: cx - 3, y: p.y + 29, len: 10 },
      { kind: 'line', x: cx + 3, y: p.y + 29, len: 10 },
    ];
    for (const part of parts) {
      particles.push({
        ...part, vx: rand(-160, 160), vy: rand(-380, -120),
        rot: rand(0, Math.PI), vr: rand(-12, 12), life: 2.5, color: ROBOT_GREEN,
      });
    }
    for (let i = 0; i < 14; i++) {
      particles.push({
        kind: 'spark', x: cx, y: p.y + p.h / 2, w: 3, h: 3,
        vx: rand(-250, 250), vy: rand(-300, 50), rot: 0, vr: 0,
        life: rand(0.3, 0.8), color: Math.random() < 0.5 ? '#ffd84a' : '#ff7a3c',
      });
    }
    HS.refresh();
    if (score > best) {
      best = score;
      newBest = true;
      try { localStorage.setItem(BEST_KEY, String(best)); } catch { /* ignore */ }
    }
    if (HS.online) newRecord = HS.submit(score);
  }

  function updateParticles(dt) {
    if (!particles) return;
    for (const pt of particles) {
      if (!pt.float) pt.vy += CFG.gravity * 0.5 * dt;
      if (pt.grow) pt.r += pt.grow * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.rot += pt.vr * dt;
      pt.life -= dt;
    }
    particles = particles.filter(pt => pt.life > 0);
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  const FONT = 'ui-monospace, Menlo, Consolas, monospace';

  function render() {
    ctx.setTransform(viewScale * dpr, 0, 0, viewScale * dpr, 0, 0);
    const pal = currentPalette();
    ctx.save();
    if (shake > 0) ctx.translate(rand(-1, 1) * shake * 24, rand(-1, 1) * shake * 24);

    drawBackground(pal);

    if (state !== 'title') {        // the title screen shows just the empty shaft
      ctx.save();
      ctx.translate(0, -Math.round(camY));
      drawDepthMarkers(pal);
      for (const pl of platforms) drawPlatform(pl);
      for (const hp of hippos) drawHippo(hp);
      for (const it of items) drawItem(it.type, it.x, it.y + Math.sin(it.t * 3) * 3, 9, it.t);
      if (state !== 'dead') drawPlayer(player);
      drawParticles();
      ctx.restore();
    }

    if (slowT > 0 && state === 'play') {
      ctx.fillStyle = `rgba(90,140,255,${0.12 * Math.min(1, slowT)})`;
      ctx.fillRect(0, 0, W, H);
    }

    // Celebration: rainbow colour cycling with a strobe pulse
    if (freefall > 0 && state !== 'title') {
      const now = performance.now();
      const pulse = 0.5 + 0.5 * Math.sin(now / 60);
      const fade = Math.min(1, freefall / 0.5);
      ctx.fillStyle = `hsla(${(now / 4) % 360},90%,60%,${(0.12 + 0.18 * pulse) * fade})`;
      ctx.fillRect(0, 0, W, H);
    }

    drawSpikes();
    ctx.restore();

    drawTouchGuide();
    drawBanner();
    drawHUD();
    drawOverlay();
  }

  function drawBackground(pal) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rgb(pal.bgTop));
    g.addColorStop(1, rgb(pal.bgBot));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Parallax back panels
    const off = (camY * 0.4) % 80;
    ctx.strokeStyle = rgb(pal.line, 0.07);
    ctx.lineWidth = 1;
    for (let y = -off; y < H; y += 80) {
      ctx.beginPath(); ctx.moveTo(CFG.wall, y); ctx.lineTo(W - CFG.wall, y); ctx.stroke();
    }
    for (let x = 60; x < W; x += 70) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }

    // Side walls
    ctx.fillStyle = rgb(pal.wall);
    ctx.fillRect(0, 0, CFG.wall, H);
    ctx.fillRect(W - CFG.wall, 0, CFG.wall, H);
    ctx.fillStyle = rgb(pal.wallLine);
    const woff = camY % 40;
    for (let y = -woff; y < H; y += 40) {
      ctx.fillRect(0, y, CFG.wall, 3);
      ctx.fillRect(W - CFG.wall, y, CFG.wall, 3);
    }
  }

  function drawDepthMarkers(pal) {
    if (!player || freefall > 0 || awaitLanding) return; // the celebration fall doesn't count as levels
    const every = 10;
    const span = CFG.rowGap * every;
    const first = Math.max(1, Math.ceil((camY - player.startY) / span));
    ctx.font = `10px ${FONT}`;
    ctx.textAlign = 'left';
    for (let k = first; ; k++) {
      const y = player.startY + k * span;
      if (y > camY + H) break;
      ctx.strokeStyle = rgb(pal.line, 0.14);
      ctx.setLineDash([4, 6]);
      ctx.beginPath(); ctx.moveTo(CFG.wall, y); ctx.lineTo(W - CFG.wall, y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = rgb(pal.line, 0.4);
      ctx.fillText(String(player.rowOffset + k * every), CFG.wall + 4, y - 4);
    }
  }

  function drawPlatform(pl) {
    if (pl.gone) return;
    const h = CFG.platH;
    let { x, y, w } = pl;

    switch (pl.type) {
      case 'solid': {
        ctx.fillStyle = '#5b6b82';
        ctx.beginPath(); ctx.roundRect(x, y, w, h, 3); ctx.fill();
        ctx.fillStyle = '#93a7c4';
        ctx.fillRect(x + 2, y, w - 4, 3);
        ctx.fillStyle = '#39445a';
        for (let i = x + 8; i < x + w - 6; i += 16) ctx.fillRect(i, y + 6, 3, 3);
        break;
      }
      case 'flimsy': {
        // Rickety wooden planks: each plank its own shade, wavy grain, the odd knot, dark
        // seams and nail heads. Hairline cracks show it's weak; they deepen as it gives way.
        const t = pl.triggered ? pl.timer / CFG.flimsyTime : 0;
        if (pl.triggered) { x += rand(-1.5, 1.5); y += rand(-1, 1); }
        const seed = pl.minX * 13.7 + pl.y * 0.31;
        const rnd = i => { const v = Math.sin(seed + i * 12.9898) * 43758.5453; return v - Math.floor(v); };
        ctx.save();
        ctx.globalAlpha = 1 - 0.5 * t;
        ctx.beginPath(); ctx.roundRect(x, y, w, h - 1, 2); ctx.clip();
        const plankW = 22;
        for (let i = 0, px = x; px < x + w; i++, px += plankW) {
          const pw = Math.min(plankW, x + w - px);
          const sh = 0.86 + rnd(i) * 0.26;
          ctx.fillStyle = `rgb(${168 * sh | 0},${116 * sh | 0},${58 * sh | 0})`;
          ctx.fillRect(px, y, pw, h - 1);
          // grain
          ctx.strokeStyle = 'rgba(92,56,22,0.55)';
          ctx.lineWidth = 0.7;
          for (let g = 0; g < 3; g++) {
            const gy = y + 2.3 + g * 3 + rnd(i * 7 + g) * 1.2;
            const ph = rnd(i * 11 + g) * 20;
            ctx.beginPath();
            ctx.moveTo(px, gy);
            for (let k = 3; k <= pw; k += 3) ctx.lineTo(px + k, gy + Math.sin((k + ph) * 0.35) * 0.6);
            ctx.stroke();
          }
          // knot
          if (rnd(i * 3 + 1) < 0.45 && pw > 10) {
            const kx = px + 4 + rnd(i * 5) * (pw - 8), ky = y + 3.5 + rnd(i * 9) * 3.5;
            ctx.fillStyle = 'rgba(80,46,16,0.75)';
            ctx.beginPath(); ctx.ellipse(kx, ky, 2.2, 1.3, 0, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(80,46,16,0.45)';
            ctx.beginPath(); ctx.ellipse(kx, ky, 3.4, 2, 0, 0, Math.PI * 2); ctx.stroke();
          }
          // seam and nail heads
          ctx.fillStyle = 'rgba(55,32,10,0.85)';
          ctx.fillRect(px + pw - 1, y, 1, h - 1);
          ctx.fillStyle = '#d9c9a2';
          if (pw > 6) { ctx.fillRect(px + 2.5, y + 2, 1.3, 1.3); ctx.fillRect(px + 2.5, y + h - 4.3, 1.3, 1.3); }
        }
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = 1 - 0.5 * t;
        ctx.fillStyle = 'rgba(255,214,150,0.55)';      // light catching the top edge
        ctx.fillRect(x + 1, y, w - 2, 1.5);
        ctx.fillStyle = 'rgba(40,22,8,0.6)';           // shadow along the bottom
        ctx.fillRect(x + 1, y + h - 2, w - 2, 1);
        // cracks: faint hairlines, getting darker and wider as it's about to break
        ctx.strokeStyle = `rgba(45,25,8,${0.45 + 0.5 * t})`;
        ctx.lineWidth = 0.8 + 1.2 * t;
        ctx.beginPath();
        for (let i = 0, cxk = x + 8 + rnd(40) * 10; cxk < x + w - 6; i++, cxk += 26 + rnd(i + 50) * 10) {
          ctx.moveTo(cxk, y + 1.5); ctx.lineTo(cxk + 2.5, y + 5); ctx.lineTo(cxk + 0.5, y + h - 3);
        }
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'deadly': {
        // Red-hot plate with flickering flames licking up from it, rising embers and a
        // glow of heat underneath. Each plate gets its own phase so they don't flicker in sync.
        const now = performance.now() / 1000;
        const seed = (pl.minX * 0.37) % 10;
        ctx.save();
        // the plate: white-hot top fading to dark red, with a pulsing glow
        ctx.shadowColor = '#ff5a1f';
        ctx.shadowBlur = 12 + 6 * Math.sin(now * 6 + seed);
        const plate = ctx.createLinearGradient(0, y, 0, y + h);
        plate.addColorStop(0, '#ffd54f');
        plate.addColorStop(0.35, '#ff7a1f');
        plate.addColorStop(1, '#7a160e');
        ctx.fillStyle = plate;
        ctx.beginPath(); ctx.roundRect(x, y, w, h, 3); ctx.fill();
        ctx.shadowBlur = 0;
        // heat shimmering underneath
        const under = ctx.createLinearGradient(0, y + h, 0, y + h + 8);
        under.addColorStop(0, `rgba(255,90,30,${0.45 + 0.15 * Math.sin(now * 7 + seed)})`);
        under.addColorStop(1, 'rgba(255,90,30,0)');
        ctx.fillStyle = under;
        ctx.fillRect(x + 2, y + h, w - 4, 8);
        // flames: rounded tongues that flicker in height and sway
        const n = Math.max(3, Math.round(w / 9));
        const slot = w / n;
        for (let i = 0; i < n; i++) {
          const fx = x + (i + 0.5) * slot + Math.sin(now * 3 + i * 2.1 + seed) * 1.5;
          const fh = 8 + 3 * Math.sin(now * 9 + i * 1.7 + seed) + 2 * Math.sin(now * 14.3 + i * 0.9 + seed);
          const lean = Math.sin(now * 4 + i * 1.3 + seed) * 2.5;
          drawFlame(fx, y + 2, fh, slot * 0.55, lean);
        }
        // embers drifting up
        for (let i = 0; i < Math.ceil(w / 30); i++) {
          const k = (now * 0.7 + i * 0.37 + seed) % 1;
          const ex = x + ((i * 0.31 + seed * 0.13) % 1) * w + Math.sin(now * 5 + i) * 3;
          ctx.fillStyle = `rgba(255,${(200 - k * 120) | 0},60,${1 - k})`;
          ctx.fillRect(ex, y - 8 - k * 24, 2, 2);
        }
        ctx.restore();
        break;
      }
      case 'spring': {
        // Pink pad on a coil; the pad squashes down when bounced on.
        const s = pl.squash / 0.25;
        const padY = y + s * 4;
        ctx.fillStyle = '#4b4f63';
        ctx.fillRect(x + 4, y + h - 3, w - 8, 3);
        ctx.strokeStyle = '#c9cbd8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = x + 10; i < x + w - 10; i += 14) {
          const top = padY + 3, bot = y + h - 3;
          ctx.moveTo(i, bot);
          ctx.lineTo(i + 4, lerp(bot, top, 0.33));
          ctx.lineTo(i - 1, lerp(bot, top, 0.66));
          ctx.lineTo(i + 3, top);
        }
        ctx.stroke();
        ctx.fillStyle = '#ff7ad9';
        ctx.beginPath(); ctx.roundRect(x, padY, w, 4, 2); ctx.fill();
        ctx.fillStyle = '#ffc2ee';
        ctx.fillRect(x + 3, padY, w - 6, 1.5);
        break;
      }
      case 'moving': {
        // Faint rail shows how far it travels.
        ctx.strokeStyle = 'rgba(127,216,227,0.25)';
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.moveTo(pl.minX + 4, y + h / 2); ctx.lineTo(pl.maxX + w - 4, y + h / 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#2f8d9a';
        ctx.beginPath(); ctx.roundRect(x, y, w, h, 3); ctx.fill();
        ctx.fillStyle = '#7fd8e3';
        ctx.fillRect(x + 2, y, w - 4, 3);
        ctx.fillStyle = '#d6f6fa';
        ctx.beginPath(); // ◀ ▶ arrows at each end
        ctx.moveTo(x + 4, y + 7); ctx.lineTo(x + 9, y + 4.5); ctx.lineTo(x + 9, y + 9.5);
        ctx.moveTo(x + w - 4, y + 7); ctx.lineTo(x + w - 9, y + 4.5); ctx.lineTo(x + w - 9, y + 9.5);
        ctx.fill();
        break;
      }
      case 'conveyor': {
        // Belt with rollers at each end; yellow chevrons slide in the belt's direction.
        ctx.fillStyle = '#23262e';
        ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
        ctx.save();
        ctx.beginPath(); ctx.rect(x + 6, y, w - 12, h); ctx.clip();
        ctx.fillStyle = '#ffc53d';
        const gap = 14;
        const off = ((pl.phase % gap) + gap) % gap;
        for (let i = x - gap + off; i < x + w + gap; i += gap) {
          ctx.beginPath();
          if (pl.dir > 0) {
            ctx.moveTo(i, y + 2); ctx.lineTo(i + 5, y + h / 2); ctx.lineTo(i, y + h - 2);
            ctx.lineTo(i - 3, y + h - 2); ctx.lineTo(i + 2, y + h / 2); ctx.lineTo(i - 3, y + 2);
          } else {
            ctx.moveTo(i, y + 2); ctx.lineTo(i - 5, y + h / 2); ctx.lineTo(i, y + h - 2);
            ctx.lineTo(i + 3, y + h - 2); ctx.lineTo(i - 2, y + h / 2); ctx.lineTo(i + 3, y + 2);
          }
          ctx.fill();
        }
        ctx.restore();
        // Rollers with a spoke that turns with the belt
        for (const rx of [x + h / 2, x + w - h / 2]) {
          ctx.fillStyle = '#8b93a5';
          ctx.beginPath(); ctx.arc(rx, y + h / 2, h / 2 - 1, 0, Math.PI * 2); ctx.fill();
          const a = pl.phase / (h / 2);
          ctx.strokeStyle = '#3a3f4b';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(rx - Math.cos(a) * 4, y + h / 2 - Math.sin(a) * 4);
          ctx.lineTo(rx + Math.cos(a) * 4, y + h / 2 + Math.sin(a) * 4);
          ctx.stroke();
        }
        break;
      }
      case 'ice': {
        // Pale translucent block with a bright top, shine streaks and little icicles.
        ctx.fillStyle = 'rgba(170,225,255,0.75)';
        ctx.beginPath(); ctx.roundRect(x, y, w, h, 3); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + 2, y, w - 4, 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = x + 10; i < x + w - 10; i += 22) { ctx.moveTo(i, y + h - 3); ctx.lineTo(i + 6, y + 3); }
        ctx.stroke();
        ctx.fillStyle = 'rgba(170,225,255,0.6)';
        ctx.beginPath();
        for (let i = x + 6; i < x + w - 6; i += 13) {
          ctx.moveTo(i, y + h); ctx.lineTo(i + 3, y + h + 5 + (i % 3) * 2); ctx.lineTo(i + 6, y + h);
        }
        ctx.fill();
        break;
      }
      case 'trapdoor': {
        // Two halves hinged at the outer ends; they swing down when it opens.
        const a = pl.openAmt * Math.PI / 2;
        const warn = pl.triggered && !pl.open && Math.floor(pl.timer * 20) % 2 === 0;
        for (const side of [0, 1]) {
          ctx.save();
          const hx = side ? x + w : x;
          ctx.translate(hx, y);
          ctx.rotate(side ? -a : a);
          const hw = w / 2;
          const sx = side ? -hw : 0;
          ctx.fillStyle = '#4a4e58';
          ctx.fillRect(sx, 0, hw, h);
          ctx.fillStyle = '#7c818d';
          ctx.fillRect(sx, 0, hw, 2.5);
          // hazard stripes along the seam
          ctx.fillStyle = warn ? '#ff5a3c' : '#e8c33a';
          const seam = side ? sx : hw - 10;
          ctx.fillRect(seam, 3, 10, h - 5);
          ctx.fillStyle = '#23262e';
          for (let k = 0; k < 3; k++) ctx.fillRect(seam + k * 4, 3, 2, h - 5);
          // hinge
          ctx.fillStyle = '#9aa0ad';
          ctx.fillRect(side ? -4 : 0, 4, 4, 4);
          ctx.restore();
        }
        break;
      }
      case 'fan': {
        // Housing with a spinning blade; translucent air streaks rising above it.
        const t = pl.phase;
        ctx.save();
        ctx.strokeStyle = 'rgba(160,255,220,0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
          const sx = x + 6 + ((i * 0.23 * w + t * 13) % (w - 12));
          const prog = ((t * 2.2 + i * 0.37) % 1);
          const sy = y - prog * CFG.fanHeight;
          ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - 9);
        }
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = '#2f3a40';
        ctx.beginPath(); ctx.roundRect(x, y, w, h, 3); ctx.fill();
        ctx.fillStyle = '#7fe0c4';
        ctx.fillRect(x + 2, y, w - 4, 2);
        // grille slots
        ctx.fillStyle = '#1a2226';
        for (let i = x + 6; i < x + w - 6; i += 6) ctx.fillRect(i, y + 3, 3, h - 5);
        // spinning blade in the middle, drawn as a squashed ellipse sweep
        const cx = x + w / 2, cy = y + h / 2;
        ctx.strokeStyle = '#c8fff0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const bl = Math.cos(t * 25) * (w * 0.25);
        ctx.moveTo(cx - bl, cy); ctx.lineTo(cx + bl, cy);
        ctx.stroke();
        break;
      }
      case 'glass': {
        ctx.fillStyle = 'rgba(200,240,255,0.28)';
        ctx.strokeStyle = 'rgba(225,250,255,0.85)';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.roundRect(x, y, w, h, 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.moveTo(x + 8, y + h - 2); ctx.lineTo(x + 14, y + 2);
        ctx.moveTo(x + 14, y + h - 2); ctx.lineTo(x + 18, y + 4);
        ctx.stroke();
        if (pl.cracked && pl.cracks) {
          ctx.strokeStyle = 'rgba(255,255,255,0.95)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (const pts of pl.cracks) {
            ctx.moveTo(x + pts[0][0], y + pts[0][1]);
            for (const [px, py] of pts.slice(1)) ctx.lineTo(x + px, y + py);
          }
          ctx.stroke();
        }
        break;
      }
    }
  }

  // One flame tongue: red outside, orange, then a yellow-white core. (fx, baseY) = bottom centre.
  const FLAME_LAYERS = [[1, 'rgba(255,80,25,0.9)'], [0.6, 'rgba(255,170,40,0.95)'], [0.3, 'rgba(255,240,150,1)']];
  function drawFlame(fx, baseY, fh, half, lean) {
    for (const [k, col] of FLAME_LAYERS) {
      const fhk = fh * k, hw = half * Math.max(0.45, k);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(fx - hw, baseY);
      ctx.bezierCurveTo(fx - hw, baseY - fhk * 0.45, fx - hw * 0.2 + lean * 0.5, baseY - fhk * 0.7, fx + lean, baseY - fhk);
      ctx.bezierCurveTo(fx + hw * 0.2 + lean * 0.5, baseY - fhk * 0.7, fx + hw, baseY - fhk * 0.45, fx + hw, baseY);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Title screen: a wall of fire burning along the bottom, with embers floating up
  function drawTitleFire() {
    const now = performance.now() / 1000;
    const glow = ctx.createLinearGradient(0, H - 170, 0, H);
    glow.addColorStop(0, 'rgba(255,70,20,0)');
    glow.addColorStop(1, `rgba(255,90,30,${0.4 + 0.08 * Math.sin(now * 5)})`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, H - 170, W, 170);
    const n = 16, slot = W / n;
    for (const row of [1, 0]) {              // taller, fainter back row first, then the front row
      ctx.globalAlpha = row ? 0.7 : 1;
      for (let i = -1; i <= n; i++) {
        const fx = (i + (row ? 0.5 : 0)) * slot + Math.sin(now * 2 + i * 1.9 + row) * 3;
        const fh = (row ? 72 : 48) + 16 * Math.sin(now * 4.3 + i * 1.3 + row * 2) + 9 * Math.sin(now * 7.9 + i * 0.7);
        const lean = Math.sin(now * 2.7 + i * 1.1 + row) * 6;
        drawFlame(fx, H + 4, fh, slot * (row ? 0.75 : 0.6), lean);
      }
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 24; i++) {
      const k = (now * (0.18 + (i % 5) * 0.03) + i * 0.137) % 1;
      const ex = ((i * 0.618) % 1) * W + Math.sin(now * 1.7 + i * 2.3) * 12;
      ctx.fillStyle = `rgba(255,${(210 - k * 130) | 0},70,${(1 - k) * 0.9})`;
      ctx.fillRect(ex, H - 20 - k * 260, 2, 2);
    }
  }

  // Power-up icons (used in the world, the HUD and the title screen)
  function drawItem(type, x, y, r, t = 0) {
    const col = POWERUPS[type].color;
    ctx.save();
    ctx.shadowColor = col; ctx.shadowBlur = 10;
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = col;
    ctx.lineCap = 'round';
    ctx.beginPath();
    switch (type) {
      case 'shield':
        ctx.moveTo(x, y - r * 0.6);
        ctx.lineTo(x + r * 0.5, y - r * 0.35);
        ctx.lineTo(x + r * 0.4, y + r * 0.2);
        ctx.lineTo(x, y + r * 0.6);
        ctx.lineTo(x - r * 0.4, y + r * 0.2);
        ctx.lineTo(x - r * 0.5, y - r * 0.35);
        ctx.closePath();
        ctx.fill();
        break;
      case 'slow': {
        ctx.lineWidth = 1.6;
        const a = t * 0.8; // slow-turning clock hand
        ctx.moveTo(x, y); ctx.lineTo(x, y - r * 0.6);
        ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45);
        ctx.stroke();
        break;
      }
      case 'magnet':
        ctx.lineWidth = r * 0.32;
        ctx.lineCap = 'butt';
        ctx.arc(x, y - r * 0.1, r * 0.42, 0, Math.PI);
        ctx.moveTo(x - r * 0.42, y - r * 0.1); ctx.lineTo(x - r * 0.42, y - r * 0.5);
        ctx.moveTo(x + r * 0.42, y - r * 0.1); ctx.lineTo(x + r * 0.42, y - r * 0.5);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - r * 0.58, y - r * 0.62, r * 0.32, r * 0.2);
        ctx.fillRect(x + r * 0.26, y - r * 0.62, r * 0.32, r * 0.2);
        break;
      case 'chute':
        ctx.arc(x, y - r * 0.05, r * 0.6, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(x - r * 0.6, y - r * 0.05); ctx.lineTo(x, y + r * 0.6);
        ctx.moveTo(x + r * 0.6, y - r * 0.05); ctx.lineTo(x, y + r * 0.6);
        ctx.moveTo(x, y - r * 0.05); ctx.lineTo(x, y + r * 0.6);
        ctx.stroke();
        break;
      case 'drill':
        ctx.moveTo(x - r * 0.45, y - r * 0.5);
        ctx.lineTo(x + r * 0.45, y - r * 0.5);
        ctx.lineTo(x, y + r * 0.65);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#555c6a';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const yy = y - r * 0.3 + k * r * 0.28;
          const hw = r * 0.4 * (1 - (k + 1) * 0.25);
          ctx.moveTo(x - hw, yy - 1.5); ctx.lineTo(x + hw, yy + 1.5);
        }
        ctx.stroke();
        break;
      case 'life':
        // Battery with a plus sign
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = col;
        ctx.strokeRect(x - r * 0.32, y - r * 0.45, r * 0.64, r * 0.95);
        ctx.fillRect(x - r * 0.14, y - r * 0.6, r * 0.28, r * 0.15);
        ctx.fillRect(x - r * 0.06, y - r * 0.25, r * 0.12, r * 0.55);
        ctx.fillRect(x - r * 0.22, y - r * 0.03, r * 0.44, r * 0.12);
        break;
    }
    ctx.restore();
  }

  const HIPPO_PINK = '#ff8fc8', HIPPO_LIGHT = '#ffc4e3', HIPPO_DARK = '#c2558f';

  // Filippo the Hippo. (x, y) = centre of his feet on the platform; dir = way he faces.
  function drawHippo(hp) {
    const { x, dir, state, t } = hp;
    let y = hp.y;
    let puff = 1;
    const laughing = state === 'laugh';
    if (laughing) y -= Math.abs(Math.sin(t * 14)) * 3;
    if (state === 'windup') puff = 1 + Math.min(1, t / CFG.fartWindup) * 0.15;
    if (state === 'walk') y -= Math.abs(Math.sin(t * 10)) * 1.2;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1); // everything below is drawn facing right
    // legs
    const swing = state === 'walk' ? Math.sin(t * 10) * 2 : 0;
    ctx.fillStyle = HIPPO_DARK;
    // (tops tucked up under the body so they stay attached, even the front one)
    const legXs = [-13, -6, 2, 8].map((lx, i) => lx - 2.5 + (i % 2 ? swing : -swing));
    legXs.forEach(lx => ctx.fillRect(lx, -10, 5, 10));
    // gold toenails (two showing on each foot), with a glint
    for (const lx of legXs) {
      for (const nx of [lx + 0.6, lx + 2.9]) {
        ctx.fillStyle = '#e8b21f';
        ctx.beginPath(); ctx.roundRect(nx, -2.2, 1.6, 2.2, [0.8, 0.8, 0, 0]); ctx.fill();
        ctx.fillStyle = '#fff2a8';
        ctx.fillRect(nx + 0.3, -1.9, 0.5, 0.7);
      }
    }
    // tail: curls up when he's about to let rip
    ctx.strokeStyle = HIPPO_DARK;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-17, -15);
    if (state === 'windup' || (laughing && t < 0.4)) ctx.quadraticCurveTo(-26, -24, -21, -30);
    else ctx.quadraticCurveTo(-22, -12, -21, -8);
    ctx.stroke();
    // body and belly
    ctx.fillStyle = HIPPO_PINK;
    ctx.beginPath(); ctx.ellipse(-3, -14, 16 * puff, 11 * puff, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = HIPPO_LIGHT;
    ctx.beginPath(); ctx.ellipse(-1, -8.5, 10, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    // head and ears
    ctx.fillStyle = HIPPO_PINK;
    ctx.beginPath(); ctx.ellipse(11, -19, 9, 8, 0, 0, Math.PI * 2); ctx.fill();
    for (const ex of [7, 13]) {
      ctx.fillStyle = HIPPO_PINK;
      ctx.beginPath(); ctx.arc(ex, -27, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = HIPPO_DARK;
      ctx.beginPath(); ctx.arc(ex, -27, 1.3, 0, Math.PI * 2); ctx.fill();
    }
    // snout, nostrils, mouth
    ctx.fillStyle = HIPPO_LIGHT;
    ctx.beginPath(); ctx.ellipse(18, -15, 7, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = HIPPO_DARK;
    for (const [nx, ny] of [[20, -18], [23, -16.5]]) { ctx.beginPath(); ctx.arc(nx, ny, 1.1, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = HIPPO_DARK;
    ctx.lineWidth = 1.2;
    if (laughing) {
      ctx.fillStyle = '#7a2350';
      ctx.beginPath(); ctx.ellipse(17.5, -11.5, 3.5, 1.8 + Math.abs(Math.sin(t * 14)) * 1.5, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(17, -13, 3, 0.15 * Math.PI, 0.75 * Math.PI); ctx.stroke(); // cheeky grin
    }
    // eye: happy squint when laughing or straining, otherwise a mischievous look
    if (laughing || state === 'windup') {
      ctx.beginPath(); ctx.arc(11, -20, 2, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(11, -21, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1b1b24';
      ctx.beginPath(); ctx.arc(12, -21, 1.3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(8.5, -25.5); ctx.lineTo(13.5, -24.2); ctx.stroke(); // naughty eyebrow
    }
    ctx.restore();
    if (laughing) {
      ctx.save();
      ctx.globalAlpha = clamp(1.4 - t, 0, 1);
      ctx.font = `bold 11px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = HIPPO_PINK;
      ctx.fillText(t < 0.7 ? 'HA!' : 'HA HA!', x + dir * 6, y - 36 - t * 10);
      ctx.restore();
    }
  }

  // Eyes + mouth, centred on fx. mood: 'smile' | 'oh' | 'frown'.
  function drawFace(fx, hy, mood) {
    ctx.fillStyle = FACE_DARK;
    ctx.strokeStyle = FACE_DARK;
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    if (mood === 'frown') {
      // Dazed X eyes
      ctx.beginPath();
      for (const ex of [fx - 3.5, fx + 3.5]) {
        ctx.moveTo(ex - 1.5, hy + 3.5); ctx.lineTo(ex + 1.5, hy + 6.5);
        ctx.moveTo(ex + 1.5, hy + 3.5); ctx.lineTo(ex - 1.5, hy + 6.5);
      }
      ctx.stroke();
    } else {
      ctx.fillRect(fx - 4.5, hy + 3.5, 2, 3);
      ctx.fillRect(fx + 2.5, hy + 3.5, 2, 3);
    }
    ctx.beginPath();
    if (mood === 'smile') {
      ctx.arc(fx, hy + 8, 3.2, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    } else if (mood === 'oh') {
      ctx.arc(fx, hy + 10.5, 1.9, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.arc(fx, hy + 13.5, 3.2, 1.15 * Math.PI, 1.85 * Math.PI);
      ctx.stroke();
    }
  }

  // LED-style face on a dark visor (robot look option)
  function drawLedFace(fx, hy, mood, now) {
    ctx.fillStyle = '#0d2414';
    ctx.beginPath(); ctx.roundRect(fx - 5.5, hy + 3, 11, 9.5, 2); ctx.fill();
    ctx.save();
    ctx.shadowColor = '#7dff9a'; ctx.shadowBlur = 4;
    ctx.fillStyle = '#9dffb0';
    const px = (x, y, s = 1.1) => ctx.fillRect(x, y, s, s);
    if (mood === 'frown') {
      for (const ex of [fx - 4.3, fx + 1.2]) {        // X eyes
        px(ex, hy + 4.4); px(ex + 2, hy + 4.4); px(ex + 1, hy + 5.4); px(ex, hy + 6.4); px(ex + 2, hy + 6.4);
      }
      px(fx - 3, hy + 10.4); for (let i = -2; i <= 1; i++) px(fx + i, hy + 9.3); px(fx + 2, hy + 10.4);
    } else {
      const blink = (now % 3.3) < 0.13;
      for (const ex of [fx - 4.2, fx + 1.6]) {
        if (blink) ctx.fillRect(ex, hy + 5.6, 2.6, 0.8); else ctx.fillRect(ex, hy + 4.4, 2.6, 2.6);
      }
      if (mood === 'smile') {
        px(fx - 3, hy + 8.4); for (let i = -2; i <= 1; i++) px(fx + i, hy + 9.5); px(fx + 2, hy + 8.4);
      } else {
        ctx.fillRect(fx - 1.3, hy + 8.2, 2.6, 2.6);         // round "oh" mouth
      }
    }
    ctx.restore();
  }

  // G4V1N. `style` picks the robot look options (defaults to the saved choices).
  // Swap this out for sprite drawing once G4V1N art exists.
  function drawPlayer(p, style = RS) {
    const { x, y, w, h, face, anim, animT: t } = p;
    // Flicker while protected after a reboot
    if (p.invuln > 0 && Math.floor(p.invuln * 12) % 2) return;
    const now = performance.now() / 1000;
    let cx = x + w / 2;
    let bob = 0;
    const dizzy = anim === 'dizzy';
    if (dizzy) cx += Math.sin(t * 7) * 2.5;
    let lLeg, rLeg, lArm, rArm;
    const hip = y + 24, shoulder = y + 16;
    const wt = style.stiffWalk ? Math.floor(t * 10) / 10 : t;   // stepped, servo-like timing

    // Shield bubble (behind him)
    if (p.shield > 0 && !(p.shield < 1.2 && Math.floor(p.shield * 10) % 2)) {
      ctx.save();
      ctx.fillStyle = 'rgba(90,200,255,0.12)';
      ctx.strokeStyle = 'rgba(90,200,255,0.8)';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#5ac8ff'; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.arc(cx, y + h / 2 - 2, 26, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    if (anim === 'drill') {
      // Spin: squash horizontally with cos() so he appears to rotate around his own axis
      const sx = Math.cos(t * 38);
      ctx.translate(cx, 0);
      ctx.scale(Math.abs(sx) < 0.15 ? 0.15 * Math.sign(sx || 1) : sx, 1);
      ctx.translate(-cx, 0);
    }

    if (anim === 'walk') {
      const s = Math.sin(wt * 16);
      bob = style.stiffWalk ? 0 : Math.abs(s) * -1.5;
      lLeg = [cx + s * 7, y + h];
      rLeg = [cx - s * 7, y + h];
      lArm = [cx - s * 6, shoulder + 8];
      rArm = [cx + s * 6, shoulder + 8];
    } else if (dizzy) {
      const wob = Math.sin(t * 7);
      lLeg = [cx - 5 - wob * 2, y + h];
      rLeg = [cx + 5 - wob * 2, y + h];
      lArm = [cx - 5, shoulder + 11];
      rArm = [cx + 5, shoulder + 11];
    } else if (anim === 'drill') {
      // Arms together overhead, legs together: a pointed drill shape
      lLeg = [cx - 2, y + h];
      rLeg = [cx + 2, y + h];
      lArm = [cx - 2, shoulder - 26];
      rArm = [cx + 2, shoulder - 26];
    } else if (anim === 'chute') {
      const s = Math.sin(t * 3) * 2;
      lLeg = [cx - 4 + s, y + h];
      rLeg = [cx + 4 + s, y + h - 1];
      lArm = [cx - 9, shoulder - 12];
      rArm = [cx + 9, shoulder - 12];
    } else if (anim === 'jump') {
      lLeg = [cx - 6, y + h - 7];
      rLeg = [cx + 6, y + h - 7];
      lArm = [cx - 9, shoulder - 10];
      rArm = [cx + 9, shoulder - 10];
    } else if (anim === 'fall') {
      const s = Math.sin(t * 22) * 3;
      lLeg = [cx - 7, y + h - 2];
      rLeg = [cx + 7, y + h - 3];
      lArm = [cx - 11, shoulder - 10 + s];
      rArm = [cx + 11, shoulder - 10 - s];
    } else {
      bob = Math.sin(t * 3) * 0.8;
      lLeg = [cx - 5, y + h];
      rLeg = [cx + 5, y + h];
      lArm = [cx - 8, shoulder + 9];
      rArm = [cx + 8, shoulder + 9];
    }

    // Parachute canopy and strings (above him)
    if (anim === 'chute') {
      const cy = y - 30, sway = Math.sin(t * 2) * 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 22 + sway, cy); ctx.lineTo(lArm[0], lArm[1]);
      ctx.moveTo(cx + 22 + sway, cy); ctx.lineTo(rArm[0], rArm[1]);
      ctx.moveTo(cx + sway, cy); ctx.lineTo(cx, shoulder - 12);
      ctx.stroke();
      ctx.fillStyle = '#ffa53d';
      ctx.beginPath(); ctx.arc(cx + sway, cy, 22, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff1dc';
      ctx.beginPath(); ctx.moveTo(cx + sway, cy); ctx.arc(cx + sway, cy, 22, Math.PI * 1.4, Math.PI * 1.6); ctx.closePath(); ctx.fill();
    }

    // Drill bit at his feet while drilling
    if (anim === 'drill') {
      ctx.fillStyle = '#d6dbe6';
      ctx.beginPath();
      ctx.moveTo(cx - 7, y + h - 2); ctx.lineTo(cx + 7, y + h - 2); ctx.lineTo(cx, y + h + 16);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#555c6a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const off = (t * 60) % 5;
      for (let k = 0; k < 4; k++) {
        const yy = y + h + off + k * 4;
        const hw = 7 * (1 - (yy - (y + h - 2)) / 18);
        if (hw > 0) { ctx.moveTo(cx - hw, yy - 1); ctx.lineTo(cx + hw, yy + 1); }
      }
      ctx.stroke();
    }

    // Thruster puffs under his feet as he takes off
    if (style.thrusters && anim === 'jump' && t < 0.35) {
      const fade = 1 - t / 0.35;
      for (const [fx, fy] of [lLeg, rLeg]) {
        const fl = (5 + Math.random() * 6) * fade;
        ctx.fillStyle = 'rgba(255,160,50,0.9)';
        ctx.beginPath(); ctx.moveTo(fx - 2.6, fy); ctx.lineTo(fx + 2.6, fy); ctx.lineTo(fx, fy + fl); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,240,170,0.95)';
        ctx.beginPath(); ctx.moveTo(fx - 1.2, fy); ctx.lineTo(fx + 1.2, fy); ctx.lineTo(fx, fy + fl * 0.55); ctx.closePath(); ctx.fill();
      }
    }

    // Limbs (two-segment with joints when that option is on) and body
    const shX = style.torso ? 5.5 : 0;   // arms attach at the torso's shoulders
    const hipX = style.torso ? 3 : 0;
    const hipY = (style.torso ? y + 25 : hip) + bob;
    const limb = (ax, ay, bx, by, out) => {
      ctx.moveTo(ax, ay);
      if (!style.joints) { ctx.lineTo(bx, by); return null; }
      const mx = (ax + bx) / 2 + out, my = (ay + by) / 2;
      ctx.lineTo(mx, my); ctx.lineTo(bx, by);
      return [mx, my];
    };
    ctx.strokeStyle = ROBOT_GREEN;
    ctx.lineWidth = style.joints ? 3 : 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Legs (and the stick body), then the torso, then arms on top so they're never hidden
    ctx.beginPath();
    if (!style.torso) { ctx.moveTo(cx, y + 13 + bob); ctx.lineTo(cx, hip + bob); }
    const joints = [
      limb(cx - hipX, hipY, lLeg[0], lLeg[1], 2 * face),
      limb(cx + hipX, hipY, rLeg[0], rLeg[1], 2 * face),
    ];
    ctx.stroke();

    if (style.torso) {
      ctx.fillStyle = '#5cc96b';
      ctx.beginPath(); ctx.roundRect(cx - 6, y + 13 + bob, 12, 13, 2); ctx.fill();
      ctx.fillStyle = ROBOT_DARK;
      ctx.fillRect(cx - 6, y + 21 + bob, 12, 1);                    // panel line
      ctx.fillStyle = Math.floor(now * 2) % 2 ? '#ff7a3c' : '#ffd84a';
      ctx.fillRect(cx - 4, y + 15 + bob, 3, 3);                      // chest light
      ctx.fillStyle = '#2c6e38';
      ctx.fillRect(cx + 1, y + 15.5 + bob, 3, 0.9);                  // vents
      ctx.fillRect(cx + 1, y + 17.5 + bob, 3, 0.9);
    }
    ctx.strokeStyle = ROBOT_GREEN;
    ctx.lineWidth = style.joints ? 3 : 2.5;
    ctx.beginPath();
    joints.push(
      limb(cx - shX, shoulder + bob, lArm[0], lArm[1] + bob, -2),
      limb(cx + shX, shoulder + bob, rArm[0], rArm[1] + bob, 2),
    );
    ctx.stroke();
    if (style.joints) {
      ctx.fillStyle = ROBOT_DARK;
      for (const j of joints) if (j) { ctx.beginPath(); ctx.arc(j[0], j[1], 1.8, 0, Math.PI * 2); ctx.fill(); }
      ctx.strokeStyle = ROBOT_DARK;
      ctx.lineWidth = 1.4;
      for (const [hx2, hy2] of [lArm, rArm]) {                       // clamp hands
        ctx.beginPath(); ctx.arc(hx2, hy2 + bob, 2.3, 0.35 * Math.PI, 1.65 * Math.PI); ctx.stroke();
      }
      if (anim !== 'drill') for (const [fx, fy] of [lLeg, rLeg]) ctx.fillRect(fx - 3.5, fy - 2.5, 7, 3); // boots
    }

    // Magnet boots
    if (p.magnet > 0 && anim !== 'drill') {
      ctx.fillStyle = (p.magnet < 1.2 && Math.floor(p.magnet * 10) % 2) ? '#7a2b35' : '#ff5a6e';
      for (const [fx, fy] of [lLeg, rLeg]) ctx.fillRect(fx - 3.5, fy - 4, 7, 5);
    }

    // Head: boxy robot with antenna and a face
    const hx = cx - 8, hy = y - 1 + bob;
    ctx.fillStyle = ROBOT_GREEN;
    ctx.beginPath(); ctx.roundRect(hx, hy, 16, 15, 3); ctx.fill();
    if (style.rivets) {
      ctx.fillStyle = ROBOT_DARK;
      for (const [rx, ry] of [[hx + 2.2, hy + 2.2], [hx + 13.8, hy + 2.2], [hx + 2.2, hy + 12.8], [hx + 13.8, hy + 12.8]]) {
        ctx.beginPath(); ctx.arc(rx, ry, 0.9, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillRect(hx - 2, hy + 5, 2, 5);                            // ear bolts
      ctx.fillRect(hx + 16, hy + 5, 2, 5);
    }
    const mood = dizzy ? 'frown'
      : (anim === 'jump' || anim === 'fall' || anim === 'drill') ? 'oh' : 'smile';
    if (style.ledFace) drawLedFace(cx + face, hy, mood, now);
    else drawFace(cx + face * 1.5, hy, mood);
    ctx.strokeStyle = ROBOT_GREEN;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cx, hy); ctx.lineTo(cx, hy - 4); ctx.stroke();
    const lightOn = !style.antenna || (now % 1) < 0.5;
    ctx.save();
    if (style.antenna && lightOn) { ctx.shadowColor = '#ff3b4e'; ctx.shadowBlur = 8; }
    ctx.fillStyle = lightOn ? '#ff3b4e' : '#5a1a22';
    ctx.beginPath(); ctx.arc(cx, hy - 5, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.restore();

    // Sparks off his feet after a hard landing
    if (style.sparks && p.landT > 0) {
      const k = 1 - p.landT / 0.25;
      ctx.strokeStyle = `rgba(255,224,138,${1 - k})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI + (i + 0.5) * Math.PI / 6;
        const r0 = 3 + k * 7, r1 = r0 + 3 + k * 4;
        ctx.moveTo(cx + Math.cos(a) * r0, y + h + Math.sin(a) * r0 * 0.6);
        ctx.lineTo(cx + Math.cos(a) * r1, y + h + Math.sin(a) * r1 * 0.6);
      }
      ctx.stroke();
    }

    // Drill speed lines either side
    if (anim === 'drill') {
      ctx.strokeStyle = 'rgba(214,219,230,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const ly = y + ((t * 300 + k * 13) % h);
        ctx.moveTo(x - 8, ly); ctx.lineTo(x - 8, ly - 8);
        ctx.moveTo(x + w + 8, ly + 5); ctx.lineTo(x + w + 8, ly - 3);
      }
      ctx.stroke();
    }

    // Stink lines rising off him after a fart
    if (p.stinky > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(160,215,80,0.85)';
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = Math.min(1, p.stinky);
      for (let i = -1; i <= 1; i++) {
        const sx = cx + i * 9, rise = (t * 25 + (i + 1) * 7) % 16;
        ctx.beginPath();
        for (let k = 0; k <= 10; k++) {
          const yy = y - 6 - rise - k * 1.4;
          const xx = sx + Math.sin(k * 0.8 + t * 6 + i) * 2.5;
          if (k === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Dizzy stars orbiting the head
    if (dizzy) {
      const hy2 = y - 1;
      ctx.fillStyle = '#ffd84a';
      for (let i = 0; i < 3; i++) {
        const a = t * 9 + i * (Math.PI * 2 / 3);
        const sx = cx + Math.cos(a) * 14;
        const sy = hy2 - 4 + Math.sin(a) * 4;
        const r = Math.sin(a) > 0 ? 4 : 2.8; // nearer stars look bigger
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rr = k % 2 ? r * 0.45 : r;
          const ang = k * Math.PI / 4;
          ctx.lineTo(sx + Math.cos(ang) * rr, sy + Math.sin(ang) * rr);
        }
        ctx.fill();
      }
    }
  }

  function drawParticles() {
    for (const pt of particles) {
      ctx.save();
      ctx.globalAlpha = clamp(pt.life * 2, 0, 1);
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rot);
      ctx.fillStyle = pt.color;
      ctx.strokeStyle = pt.color;
      if (pt.kind === 'gas') {
        ctx.globalAlpha = clamp(pt.life, 0, 1) * 0.45;
        ctx.beginPath(); ctx.arc(0, 0, pt.r, 0, Math.PI * 2); ctx.fill();
      } else if (pt.kind === 'line') {
        ctx.lineWidth = 2.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-pt.len / 2, 0); ctx.lineTo(pt.len / 2, 0); ctx.stroke();
      } else if (pt.kind === 'shard') {
        ctx.beginPath(); ctx.moveTo(-pt.w / 2, pt.h / 2); ctx.lineTo(0, -pt.h / 2); ctx.lineTo(pt.w / 2, pt.h / 2); ctx.closePath(); ctx.fill();
      } else {
        ctx.fillRect(-pt.w / 2, -pt.h / 2, pt.w, pt.h);
        if (pt.kind === 'head') drawFace(0, -pt.h / 2, 'frown');
      }
      ctx.restore();
    }
  }

  function drawSpikes() {
    const plate = 10;
    // On the title screen the spikes are long and lively, like the flames at the bottom
    const title = state === 'title';
    const tooth = title ? 26 : 18;
    const len = title ? 82 : spikeLen;

    // Red danger glow that strengthens as the player gets close
    if (player && state !== 'dead') {
      const dist = player.y - camY - spikeLen;
      const safe = player.shield > 0 || player.invuln > 0;
      const danger = (safe ? 0.4 : 1) * (1 - clamp(dist / 160, 0, 1));
      if (danger > 0) {
        const g = ctx.createLinearGradient(0, spikeLen, 0, spikeLen + 120);
        g.addColorStop(0, `rgba(255,40,60,${0.35 * danger})`);
        g.addColorStop(1, 'rgba(255,40,60,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, spikeLen, W, 120);
      }

    }

    ctx.fillStyle = '#2a2f3a';
    ctx.fillRect(0, 0, W, plate);
    ctx.fillStyle = '#4a5263';
    ctx.fillRect(0, plate - 2, W, 2);

    if (title) {
      const glow = ctx.createLinearGradient(0, 0, 0, 150);
      glow.addColorStop(0, 'rgba(255,40,60,0.22)');
      glow.addColorStop(1, 'rgba(255,40,60,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, 150);
    }

    const g = ctx.createLinearGradient(0, plate, 0, len);
    g.addColorStop(0, '#9aa3b5');
    g.addColorStop(0.75, '#c9d0dc');
    g.addColorStop(1, '#ff5566');
    ctx.fillStyle = g;
    // Each tooth grows and shrinks in a travelling wave, like the title flames. The longest
    // teeth always reach spikeLen (where they hurt), so the wave never makes them unfair.
    const t = performance.now() / 1000;
    const amp = title ? 44 : Math.min(9, (spikeLen - plate) * 0.4);
    ctx.beginPath();
    for (let x = 0; x < W; x += tooth) {
      let wave = 0.5 + 0.5 * Math.sin(t * 3.2 - x * 0.05 + 0.8 * Math.sin(t * 0.9 + x * 0.02));
      if (title) wave = 0.6 * wave + 0.4 * (0.5 + 0.5 * Math.sin(t * 5.1 + x * 0.13));  // flickery, like flames
      ctx.moveTo(x, plate);
      ctx.lineTo(x + tooth / 2, len - amp * (1 - wave));
      ctx.lineTo(x + tooth, plate);
    }
    ctx.fill();
  }

  // Touch players: a reminder of the gestures for the first few seconds of a game
  function drawTouchGuide() {
    if (inputMode !== 'touch' || state !== 'play' || !player || time > 5) return;
    const a = clamp(5 - time, 0, 1) * 0.9;
    const cx = player.x + player.w / 2, fy = player.y + player.h - camY;
    const wob = Math.sin(performance.now() / 180) * 4;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = '#ffd84a';
    ctx.fillStyle = '#ffd84a';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    const arrow = (x1, y1, x2, y2) => {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      const ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - Math.cos(ang - 0.5) * 7, y2 - Math.sin(ang - 0.5) * 7);
      ctx.lineTo(x2 - Math.cos(ang + 0.5) * 7, y2 - Math.sin(ang + 0.5) * 7);
      ctx.closePath(); ctx.fill();
    };
    arrow(cx, fy - 52, cx, fy - 82 - wob);                    // swipe up
    arrow(cx, fy + 18, cx, fy + 48 + wob);                    // swipe down
    arrow(cx - 26, fy - 18, cx - 52 - wob, fy - 18);          // drag left
    arrow(cx + 26, fy - 18, cx + 52 + wob, fy - 18);          // drag right
    text('swipe ↑ to jump', fy - 92, 13, '#ffd84a', 'bold');
    text('swipe ↓ to fall', fy + 70, 13, '#ffd84a', 'bold');
    text('drag ← → to move', fy + 88, 12, '#cfd6e4');
    ctx.restore();
  }

  function drawBanner() {
    if (!banner || state === 'title') return;
    const t = banner.t;
    const a = Math.min(1, t / 0.3, (3.2 - t) / 0.6);
    if (a <= 0) return;
    const pal = currentPalette();
    ctx.save();
    ctx.globalAlpha = a;
    const by = H - CFG.hudH - 96; // low on screen, clear of the player (camera keeps them higher)
    ctx.fillStyle = 'rgba(7,10,16,0.6)';
    ctx.fillRect(0, by, W, 84);
    ctx.fillStyle = rgb(pal.line, 0.9);
    ctx.fillRect(0, by, W, 2);
    ctx.fillRect(0, by + 82, W, 2);
    text(banner.title, by + 26, 13, rgb(pal.line), 'bold');
    text(banner.name, by + 52, 24, '#ffffff', 'bold');
    text(banner.sub, by + 73, 12, '#cfd6e4');
    ctx.restore();
  }

  function drawHUD() {
    if (state === 'title') return;
    ctx.fillStyle = 'rgba(7,10,16,0.6)';
    ctx.fillRect(0, H - 40, W, 40);
    ctx.font = `bold 22px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${score}`, 16, H - 20);
    const scoreW = ctx.measureText(String(score)).width;
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = '#8c9ab3';
    ctx.fillText(loop > 1 ? `LV · LOOP ${loop}` : 'LEVELS', 24 + scoreW, H - 19);
    ctx.textAlign = 'right';
    const bestText = `BEST ${best}`;
    ctx.fillText(bestText, W - 16, H - 19);
    const bestW = ctx.measureText(bestText).width;
    ctx.textBaseline = 'alphabetic';

    if (!player) return;
    // Extra lives, just left of BEST
    for (let i = 0; i < player.lives; i++) drawItem('life', W - 30 - bestW - i * 18, H - 20, 7);

    // Active timed power-ups with time-remaining bars
    const active = [];
    for (const type of ['shield', 'slow', 'magnet', 'chute', 'drill']) {
      const left = type === 'slow' ? slowT : player[type];
      if (left > 0) active.push([type, left / POWERUPS[type].time]);
    }
    const spacing = 42;
    let x = W / 2 - (active.length * spacing) / 2 + 10 - (player.lives ? 20 : 0);
    for (const [type, frac] of active) {
      drawItem(type, x, H - 20, 7, performance.now() / 1000);
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(x + 11, H - 22, 20, 5);
      ctx.fillStyle = POWERUPS[type].color;
      ctx.fillRect(x + 11, H - 22, 20 * frac, 5);
      x += spacing;
    }
  }

  function panel(height) {
    const pw = 320, px = (W - pw) / 2, py = (H - height) / 2;
    ctx.fillStyle = 'rgba(7,10,16,0.85)';
    ctx.beginPath(); ctx.roundRect(px, py, pw, height, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(160,190,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
    return py;
  }

  function text(str, y, size, color, weight = '', x = W / 2) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(str, x, y);
  }

  // Title screen: G4V1N and Filippo either side of the logo. Every few seconds Filippo
  // turns round and lets one off, and G4V1N goes dizzy.
  function drawTitleFriends(py) {
    const now = performance.now() / 1000;
    const cycle = now % 7;
    const gx = W / 2 - 122, hx = W / 2 + 120, floor = py + 66;
    // little ledges for them to stand on
    for (const [lx, lw] of [[gx - 22, 44], [hx - 26, 52]]) {
      ctx.fillStyle = '#5b6b82';
      ctx.beginPath(); ctx.roundRect(lx, floor, lw, 7, 2); ctx.fill();
      ctx.fillStyle = '#93a7c4';
      ctx.fillRect(lx + 2, floor, lw - 4, 2);
    }
    let hState = 'idle', ht = cycle, hDir = -1;            // faces G4V1N…
    if (cycle > 5 && cycle < 5.35) { hState = 'windup'; ht = cycle - 5; hDir = 1; } // …turns his back…
    else if (cycle >= 5.35 && cycle < 6.75) { hState = 'laugh'; ht = cycle - 5.35; hDir = 1; }
    // gas puffs drifting from his back end
    if (hState === 'laugh') {
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const k = ht + i * 0.12;
        ctx.globalAlpha = clamp(1.2 - k, 0, 1) * 0.45;
        ctx.fillStyle = i % 2 ? 'rgb(170,220,90)' : 'rgb(200,230,120)';
        ctx.beginPath(); ctx.arc(hx - 30 - k * 30 - i * 6, floor - 14 - i * 3 + Math.sin(k * 5 + i) * 3, 5 + k * 12, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    drawHippo({ x: hx, y: floor, dir: hDir, state: hState, t: ht });
    const dizzy = cycle >= 5.6 && cycle < 6.9;
    drawPlayer({
      x: gx - 10, y: floor - 34, w: 20, h: 34, face: 1, anim: dizzy ? 'dizzy' : 'stand', animT: now,
      shield: 0, magnet: 0, invuln: 0, stinky: dizzy ? 1 : 0,
    });
  }

  function drawOverlay() {
    const blink = Math.floor(performance.now() / 500) % 2 === 0;
    if (state === 'title') drawTitleFire();
    if (state === 'title') {
      text('A game by NoFoe', 140, 13, '#cfd6e4', 'bold');
      text(VERSION, 158, 10, 'rgba(140,154,179,0.7)');
      const touch = inputMode === 'touch';
      const gap = touch ? 48 : 0;      // touch lists fewer controls, so its panel is shorter
      const py = panel(356 - gap);
      drawTitleFriends(py);
      text('G4V1N', py + 56, 42, ROBOT_GREEN, 'bold');
      text('the robot', py + 76, 13, ROBOT_GREEN);
      text('& his naughty friend Filippo the Hippo', py + 100, 12, HIPPO_PINK);
      const rows = touch
        ? [['drag ← →', 'move'], ['swipe ↑', 'jump'], ['swipe ↓', 'fall']]
        : [['← →', 'move'], ['↑', 'jump'], ['↓', 'fall'], ['P', 'pause'], ['M', 'music on/off']];
      rows.forEach(([k, label], i) => {
        const y = py + 144 + i * 24;
        ctx.font = `bold 14px ${FONT}`; ctx.fillStyle = '#ffd84a'; ctx.textAlign = 'right';
        ctx.fillText(k, W / 2 + (touch ? 24 : -14), y);
        ctx.font = `14px ${FONT}`; ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left';
        ctx.fillText(label, W / 2 + (touch ? 42 : 4), y);
      });
      if (touch) {
        if (blink) text('TAP TO START', py + 296 - gap, 14, '#ffd84a', 'bold');
      } else {
        if (blink) text('PRESS SPACE TO START', py + 296, 14, '#ffd84a', 'bold');
      }
      if (best > 0 || HS.online) {
        text(HS.online ? `YOUR BEST ${best}  ·  WORLD RECORD ${Math.max(HS.record, best)}` : `YOUR BEST ${best}`,
          py + 334 - gap, 11, '#8c9ab3', 'bold');
      }
    } else if (state === 'paused') {
      const py = panel(120);
      text('PAUSED', py + 55, 28, '#cfe8ff', 'bold');
      text(inputMode === 'touch' ? 'tap to resume' : 'Space or P to resume', py + 88, 12, '#8c9ab3');
    } else if (state === 'dead' && deadT > 0.4) {
      const py = panel(HS.online ? 275 : 255);
      text('SYSTEM FAILURE', py + 50, 24, '#ff5566', 'bold');
      text(deathCause, py + 76, 12, '#8c9ab3');
      text(String(score), py + 135, 48, '#ffffff', 'bold');
      text('LEVELS', py + 157, 11, '#8c9ab3');
      text(newRecord ? 'NEW WORLD RECORD!' : newBest ? 'NEW BEST!' : `BEST ${best}`,
        py + 182, 13, newBest || newRecord ? '#ffd84a' : '#8c9ab3', 'bold');
      let ry = py + 210;
      if (HS.online) {
        if (!newRecord) text(`WORLD RECORD ${Math.max(HS.record, best)}`, py + 202, 11, '#8c9ab3', 'bold');
        ry += 20;
      }
      if (blink && deadT > 0.6) text(inputMode === 'touch' ? 'TAP TO RETRY' : 'SPACE TO RETRY', ry, 13, '#ffd84a', 'bold');
    }
  }

  // Tell the music engine what's going on (see music.js)
  function syncMusic() {
    if (!window.MUSIC) return;
    const p = player;
    const w = clamp(curWorld, 0, worldOrder.length - 1);
    const safe = p && (p.shield > 0 || p.invuln > 0);
    const near = p ? 1 - clamp((p.y - camY - spikeLen) / 180, 0, 1) : 0;
    MUSIC.set({
      state: state === 'play' && freefall > 0 ? 'freefall' : state,
      world: w,
      worldId: worldOrder[w],
      progress: clamp(((score - loopStart) % CFG.worldRows) / CFG.worldRows, 0, 1),
      speed: speedLevel,
      slow: state === 'play' && slowT > 0,
      danger: state === 'play' && freefall <= 0 ? near * (safe ? 0.4 : 1) : 0,
      dizzy: !!(p && p.stun > 0 && state === 'play'),
      loop,
    });
  }

  // ---------------------------------------------------------------------------
  // Main loop (fixed timestep for consistent physics)
  // ---------------------------------------------------------------------------
  const STEP = 1 / 120;
  let last = performance.now(), acc = 0;
  function frame(now) {
    acc += Math.min(0.1, (now - last) / 1000);
    last = now;
    while (acc >= STEP) {
      update(STEP);
      for (const k in pressed) delete pressed[k];
      acc -= STEP;
    }
    syncMusic();
    render();
    requestAnimationFrame(frame);
  }

  reset();
  requestAnimationFrame(frame);
})();
