import styles from './knife_skills.css?inline';
import { START_OVERLAY_STYLES, formatDurationMs, showStartOverlay } from './game_start_overlay.js';

const PRODUCE_POOL = [
  'apple',
  'lemon',
  'watermelon',
  'strawberry',
  'kiwi',
  'banana',
  'orange',
  'pineapple',
];
const BONUS_TYPE = 'golden_pomegranate';
const HAZARD_POOL = ['bomb', 'boot'];

const HAZARD_HE = {
  bomb: 'פצצה',
  boot: 'נעל',
};

const DIFFICULTY_PRESETS = {
  easy: {
    toSlice: 20,
    maxStrikes: 4,
    gravity: 0.155,
    baseIntervalMs: 1600,
    decreasePerSpawnMs: 22,
    minIntervalMs: 950,
    multiSpawnBaseChance: 0,
    multiSpawnPerSpawn: 0.01,
    multiSpawnCap: 0.28,
    hazardBaseChance: 0.04,
    hazardPerSpawn: 0.003,
    hazardCap: 0.12,
    bonusChance: 0,
    endless: false,
  },
  medium: {
    toSlice: 30,
    maxStrikes: 3,
    gravity: 0.18,
    baseIntervalMs: 1400,
    decreasePerSpawnMs: 25,
    minIntervalMs: 700,
    multiSpawnBaseChance: 0,
    multiSpawnPerSpawn: 0.014,
    multiSpawnCap: 0.4,
    hazardBaseChance: 0.05,
    hazardPerSpawn: 0.005,
    hazardCap: 0.2,
    bonusChance: 0.04,
    endless: false,
  },
  hard: {
    toSlice: 45,
    maxStrikes: 2,
    gravity: 0.205,
    baseIntervalMs: 1150,
    decreasePerSpawnMs: 26,
    minIntervalMs: 520,
    multiSpawnBaseChance: 0.12,
    multiSpawnPerSpawn: 0.018,
    multiSpawnCap: 0.58,
    hazardBaseChance: 0.1,
    hazardPerSpawn: 0.006,
    hazardCap: 0.28,
    bonusChance: 0.07,
    endless: false,
  },
  endless: {
    toSlice: 99999,
    maxStrikes: 3,
    gravity: 0.185,
    baseIntervalMs: 1320,
    decreasePerSpawnMs: 16,
    minIntervalMs: 480,
    multiSpawnBaseChance: 0.06,
    multiSpawnPerSpawn: 0.012,
    multiSpawnCap: 0.65,
    hazardBaseChance: 0.06,
    hazardPerSpawn: 0.004,
    hazardCap: 0.26,
    bonusChance: 0.07,
    endless: true,
  },
};

const TUNING = {
  fruit: {
    sizePx: 72,
    hitRadiusPx: 34,
  },
  physics: {
    spawnMargin: 0.1,
    minUpwardVel: 10.5,
    upwardVelJitter: 4,
    angularVelMax: 4,
    sliceKick: 1.2,
    halfAngularBoost: 1.5,
  },
  spawn: {
    multiSpawnOffsetMs: 90,
  },
  stroke: {
    minVelocityPxPerMs: 0.4,
    trailMaxPoints: 14,
    trailFadeMs: 220,
  },
  juice: {
    particleCount: 7,
    speedMin: 1.4,
    speedRange: 2.4,
    lifetimeMs: 360,
  },
  combo: {
    minToShow: 2,
    floatMs: 720,
    sameDirCosMin: 0.707,
  },
};

let knifeIntroPending = true;

function randomFrom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function segmentPointDistanceSq(p1x, p1y, p2x, p2y, cx, cy) {
  const dx = p2x - p1x;
  const dy = p2y - p1y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const ax = cx - p1x;
    const ay = cy - p1y;
    return ax * ax + ay * ay;
  }
  let t = ((cx - p1x) * dx + (cy - p1y) * dy) / lenSq;
  t = clamp(t, 0, 1);
  const closestX = p1x + t * dx;
  const closestY = p1y + t * dy;
  const ex = cx - closestX;
  const ey = cy - closestY;
  return ex * ex + ey * ey;
}

export class KnifeSkillsGame {
  static resetSession() {
    knifeIntroPending = true;
  }

  constructor(container, config = {}) {
    this.container = container;
    this.difficulty = config.difficulty || 'medium';
    const preset = DIFFICULTY_PRESETS[this.difficulty] || DIFFICULTY_PRESETS.medium;
    this.config = Object.assign(
      {
        onComplete: null,
        onGameOver: null,
        onInteraction: null,
        playSound: null,
      },
      preset,
      config,
    );

    this.isEndless = Boolean(this.config.endless || this.difficulty === 'endless');

    this.state = {
      fruits: [],
      sliced: 0,
      score: 0,
      strikes: 0,
      spawnCounter: 0,
      isRunning: false,
      isPaused: false,
    };

    this.fieldEl = null;
    this.fieldRect = null;
    this.trailPathEl = null;
    this.strikePipsEls = [];
    this.slicedCountEl = null;
    this._removeStartOverlay = null;
    this.gameLoopId = null;
    this.spawnerId = null;
    this.fruitIdCounter = 0;
    this.firstInteractionFired = false;
    this.stroke = null;
    this.pendingMultiSpawns = [];

    this._onPointerDown = this.onPointerDown.bind(this);
    this._onPointerMove = this.onPointerMove.bind(this);
    this._onPointerUp = this.onPointerUp.bind(this);
    this._onResize = this.onResize.bind(this);
  }

  _applyDifficulty(nextDifficulty) {
    this.difficulty = nextDifficulty;
    const preset = DIFFICULTY_PRESETS[nextDifficulty] || DIFFICULTY_PRESETS.medium;
    Object.assign(this.config, preset, { difficulty: nextDifficulty });
    this.isEndless = Boolean(preset.endless || nextDifficulty === 'endless');
    this._renderHud();
  }

  async start() {
    this.state.isRunning = false;
    this.state.isPaused = false;
    this.render();
    this.fieldEl = this.container.querySelector('#knife-field');
    this.trailPathEl = this.container.querySelector('#knife-trail-path');
    this._renderHud();
    this.measureField();

    this.fieldEl.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('resize', this._onResize);

    await this.preloadAssets();

    const shouldSkipIntro = Boolean(this.config.skipIntro) || !knifeIntroPending;
    if (!shouldSkipIntro) {
      knifeIntroPending = false;
      this.showStartOverlay();
    } else {
      this.beginPlay();
    }
  }

  measureField() {
    if (!this.fieldEl) return;
    const rect = this.fieldEl.getBoundingClientRect();
    this.fieldRect = { width: rect.width, height: rect.height };
  }

  onResize() {
    this.measureField();
  }

  async preloadAssets() {
    const urls = [...PRODUCE_POOL, BONUS_TYPE, ...HAZARD_POOL].map((type) => {
      if (HAZARD_POOL.includes(type)) {
        return new URL(`./assets/knife/hazard_${type}.png`, import.meta.url).href;
      }
      return new URL(`./assets/knife/${type}.png`, import.meta.url).href;
    });
    await Promise.all(
      urls.map(
        (url) =>
          new Promise((res) => {
            const img = new Image();
            img.onload = res;
            img.onerror = res;
            img.src = url;
          }),
      ),
    );
  }

  showStartOverlay() {
    const gameEl = this.container.querySelector('.knife-game');
    if (!gameEl) return;

    const tileUrl = new URL('./assets/tiles/knife.png', import.meta.url).href;
    const progress = this.config.progress || null;
    const instructions = this.isEndless
      ? 'החליקו על הפירות וצברו קומבו! היזהרו מפצצה ונעל — 3 פספוסים וסוף המשחק.'
      : 'החליקו את האצבע על הפירות כדי לחתוך אותם. היזהרו מהפצצה והנעל!';

    this._removeStartOverlay = showStartOverlay(gameEl, {
      emoji: '',
      title: 'אמנות הסכין',
      instructions,
      difficulties: this.config.difficultyOptions || undefined,
      selectedDifficulty: this.difficulty,
      stars: progress ? progress.stars : undefined,
      getBestLabel: (diffKey) => {
        const tier = progress?.tiers?.[diffKey];
        if (!tier) return '';
        if (diffKey === 'endless' && typeof tier.bestScore === 'number') {
          return `השיא שלך: ${tier.bestScore} נק׳`;
        }
        if (typeof tier.bestTimeMs === 'number') {
          return `השיא שלך: ${formatDurationMs(tier.bestTimeMs)}`;
        }
        return '';
      },
      onDifficultyChange: (nextDiff) => {
        this._applyDifficulty(nextDiff);
        if (typeof this.config.onDifficultyChange === 'function') {
          this.config.onDifficultyChange(nextDiff);
        }
      },
      onStart: () => {
        this._removeStartOverlay = null;
        this.beginPlay();
      },
    });

    const emojiEl = gameEl.querySelector('.game-start-emoji');
    if (emojiEl) {
      emojiEl.innerHTML = `<img class="knife-start-img" src="${tileUrl}" alt="" />`;
    }
  }

  beginPlay() {
    if (this._removeStartOverlay) {
      this._removeStartOverlay();
      this._removeStartOverlay = null;
    }
    if (this.state.isRunning) return;
    this.measureField();
    this.state.isRunning = true;
    this.state.isPaused = false;
    this._renderHud();

    if (!this.firstInteractionFired && this.config.onInteraction) {
      this.firstInteractionFired = true;
      this.config.onInteraction();
    }
    this.startGameLoop();
    this.startSpawner();
    this.spawnFruit();
  }

  pause() {
    if (!this.state.isRunning || this.state.isPaused) return;
    this.state.isPaused = true;
    if (this.gameLoopId) {
      cancelAnimationFrame(this.gameLoopId);
      this.gameLoopId = null;
    }
    if (this.spawnerId) {
      clearTimeout(this.spawnerId);
      this.spawnerId = null;
    }
    for (const id of this.pendingMultiSpawns) clearTimeout(id);
    this.pendingMultiSpawns = [];
  }

  resume() {
    if (!this.state.isRunning || !this.state.isPaused) return;
    this.state.isPaused = false;
    this.startGameLoop();
    this.startSpawner();
  }

  startGameLoop() {
    const loop = () => {
      if (!this.state.isRunning || this.state.isPaused) return;
      this.advancePhysics();
      this.cullOffscreen();
      this.gameLoopId = requestAnimationFrame(loop);
    };
    this.gameLoopId = requestAnimationFrame(loop);
  }

  currentSpawnInterval() {
    const base = this.config.baseIntervalMs ?? 1400;
    const dec = this.config.decreasePerSpawnMs ?? 25;
    const min = this.config.minIntervalMs ?? 700;
    return Math.max(min, base - this.state.spawnCounter * dec);
  }

  currentHazardChance() {
    const base = this.config.hazardBaseChance ?? 0.05;
    const per = this.config.hazardPerSpawn ?? 0.005;
    const cap = this.config.hazardCap ?? 0.2;
    return Math.min(cap, base + this.state.spawnCounter * per);
  }

  currentMultiSpawnChance() {
    const base = this.config.multiSpawnBaseChance ?? 0;
    const per = this.config.multiSpawnPerSpawn ?? 0.014;
    const cap = this.config.multiSpawnCap ?? 0.4;
    return Math.min(cap, base + this.state.spawnCounter * per);
  }

  startSpawner() {
    const tick = () => {
      if (!this.state.isRunning || this.state.isPaused) return;
      this.spawnFruit();
      if (Math.random() < this.currentMultiSpawnChance()) {
        const extras = 1 + Math.floor(Math.random() * 2);
        for (let i = 1; i <= extras; i += 1) {
          const t = setTimeout(() => {
            this.pendingMultiSpawns = this.pendingMultiSpawns.filter((id) => id !== t);
            if (this.state.isRunning && !this.state.isPaused) this.spawnFruit();
          }, TUNING.spawn.multiSpawnOffsetMs * i);
          this.pendingMultiSpawns.push(t);
        }
      }
      this.spawnerId = setTimeout(tick, this.currentSpawnInterval());
    };
    this.spawnerId = setTimeout(tick, this.currentSpawnInterval());
  }

  spawnFruit() {
    if (!this.fieldEl || !this.fieldRect) return;
    const hazardChance = this.currentHazardChance();
    const bonusChance = this.config.bonusChance ?? 0;
    const roll = Math.random();

    let isHazard = false;
    let isBonus = false;
    let type;

    if (roll < hazardChance) {
      isHazard = true;
      type = randomFrom(HAZARD_POOL);
    } else if (roll < hazardChance + bonusChance) {
      isBonus = true;
      type = BONUS_TYPE;
    } else {
      type = randomFrom(PRODUCE_POOL);
    }

    const { width, height } = this.fieldRect;
    const gravity = this.config.gravity ?? 0.18;
    const { spawnMargin, minUpwardVel, upwardVelJitter, angularVelMax } = TUNING.physics;
    const usableWidth = width * (1 - 2 * spawnMargin);
    const startX = width * spawnMargin + Math.random() * usableWidth - TUNING.fruit.sizePx / 2;
    const startY = height + TUNING.fruit.sizePx;

    const vy = -(minUpwardVel + Math.random() * upwardVelJitter);
    const flightFrames = Math.max(60, (2 * Math.abs(vy)) / gravity);
    const aimX = width * (spawnMargin + Math.random() * (1 - 2 * spawnMargin));
    const vx = ((aimX - startX) / flightFrames) * 0.7;
    const angularVel = (Math.random() - 0.5) * 2 * angularVelMax;

    const el = document.createElement('div');
    el.className = `knife-fruit knife-fruit--${type}${isHazard ? ' knife-fruit--hazard' : ''}${isBonus ? ' knife-fruit--bonus' : ''}`;
    el.style.transform = `translate(${startX}px, ${startY}px) rotate(0deg)`;
    this.fieldEl.appendChild(el);

    const id = ++this.fruitIdCounter;
    this.state.fruits.push({
      id,
      type,
      isHazard,
      isBonus,
      x: startX,
      y: startY,
      vx,
      vy,
      rotation: 0,
      angularVel,
      sliced: false,
      el,
      halves: null,
    });
    this.state.spawnCounter += 1;
  }

  advancePhysics() {
    const gravity = this.config.gravity ?? 0.18;
    for (const f of this.state.fruits) {
      if (!f.sliced) {
        f.vy += gravity;
        f.x += f.vx;
        f.y += f.vy;
        f.rotation += f.angularVel;
        f.el.style.transform = `translate(${f.x}px, ${f.y}px) rotate(${f.rotation}deg)`;
      } else if (f.halves) {
        for (const h of f.halves) {
          h.vy += gravity;
          h.x += h.vx;
          h.y += h.vy;
          h.rotation += h.angularVel;
          h.el.style.transform = `translate(${h.x}px, ${h.y}px) rotate(${h.rotation}deg)`;
        }
      }
    }
  }

  cullOffscreen() {
    if (!this.fieldRect) return;
    const fieldH = this.fieldRect.height;
    const margin = TUNING.fruit.sizePx * 1.5;
    for (let i = this.state.fruits.length - 1; i >= 0; i -= 1) {
      const f = this.state.fruits[i];
      if (!f.sliced) {
        if (f.y > fieldH + margin) {
          f.el.remove();
          this.state.fruits.splice(i, 1);
          // Missing a rare bonus fruit does not penalize with a strike
          if (!f.isHazard && !f.isBonus) this.handleMiss();
        }
      } else if (f.halves) {
        let allGone = true;
        for (const h of f.halves) {
          if (h.y > fieldH + margin) {
            h.el.remove();
          } else {
            allGone = false;
          }
        }
        if (allGone) this.state.fruits.splice(i, 1);
      }
    }
  }

  handleMiss() {
    if (!this.state.isRunning) return;
    this.state.strikes += 1;
    const pip = this.strikePipsEls[this.state.strikes - 1];
    if (pip) pip.classList.add('knife-strike-pip--filled');
    if (typeof this.config.playSound === 'function') this.config.playSound('error');
    if (this.state.strikes >= this.config.maxStrikes) {
      this.endRun('miss');
    }
  }

  endRun(kind, sliceContext = null) {
    this.state.isRunning = false;
    this.state.isPaused = false;
    if (this.spawnerId) {
      clearTimeout(this.spawnerId);
      this.spawnerId = null;
    }
    if (this.gameLoopId) {
      cancelAnimationFrame(this.gameLoopId);
      this.gameLoopId = null;
    }
    for (const id of this.pendingMultiSpawns) clearTimeout(id);
    this.pendingMultiSpawns = [];

    const stats = { score: this.isEndless ? this.state.score : this.state.sliced };
    if (kind === 'miss') {
      if (this.config.onGameOver) this.config.onGameOver('פספסת יותר מדי פירות!', stats);
    } else if (kind === 'hazard') {
      const heName = sliceContext ? HAZARD_HE[sliceContext.type] || 'מכשול' : 'מכשול';
      if (this.config.onGameOver) this.config.onGameOver(`פגעת ב${heName}!`, stats);
    }
  }

  // --- Pointer input ---

  onPointerDown(e) {
    if (!this.state.isRunning || this.state.isPaused) return;
    e.preventDefault();
    try {
      this.fieldEl.setPointerCapture(e.pointerId);
    } catch {
      /* setPointerCapture may throw if pointer is inactive */
    }
    const local = this.toFieldLocal(e.clientX, e.clientY);
    this.stroke = {
      pointerId: e.pointerId,
      points: [{ x: local.x, y: local.y, t: performance.now() }],
      runDir: null,
      runCount: 0,
      runLastPoint: null,
    };
    this.trailPathEl.setAttribute('d', '');
    this.trailPathEl.classList.add('knife-trail-path--active');
    this.fieldEl.addEventListener('pointermove', this._onPointerMove);
    this.fieldEl.addEventListener('pointerup', this._onPointerUp);
    this.fieldEl.addEventListener('pointercancel', this._onPointerUp);
  }

  onPointerMove(e) {
    if (!this.stroke || e.pointerId !== this.stroke.pointerId) return;
    if (!this.state.isRunning || this.state.isPaused) return;
    e.preventDefault();
    const local = this.toFieldLocal(e.clientX, e.clientY);
    const now = performance.now();
    const pts = this.stroke.points;
    const prev = pts[pts.length - 1];
    pts.push({ x: local.x, y: local.y, t: now });
    if (pts.length > TUNING.stroke.trailMaxPoints) pts.shift();

    this.updateTrailPath();

    const dt = Math.max(1, now - prev.t);
    const dist = Math.hypot(local.x - prev.x, local.y - prev.y);
    if (dist / dt >= TUNING.stroke.minVelocityPxPerMs) {
      this.checkSliceHits(prev, local);
    }
  }

  onPointerUp(e) {
    if (!this.stroke || e.pointerId !== this.stroke.pointerId) return;
    this.finalizeRun();
    try {
      this.fieldEl.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    this.fieldEl.removeEventListener('pointermove', this._onPointerMove);
    this.fieldEl.removeEventListener('pointerup', this._onPointerUp);
    this.fieldEl.removeEventListener('pointercancel', this._onPointerUp);
    this.trailPathEl.classList.remove('knife-trail-path--active');
    setTimeout(() => {
      if (!this.stroke && this.trailPathEl) this.trailPathEl.setAttribute('d', '');
    }, TUNING.stroke.trailFadeMs);
    this.stroke = null;
  }

  recordSliceInRun(angleRad, x, y) {
    const stroke = this.stroke;
    if (!stroke) return;
    const dir = { x: Math.cos(angleRad), y: Math.sin(angleRad) };
    if (stroke.runDir) {
      const cos = dir.x * stroke.runDir.x + dir.y * stroke.runDir.y;
      if (cos < TUNING.combo.sameDirCosMin) {
        this.finalizeRun();
      }
    }
    if (!stroke.runDir) stroke.runDir = dir;
    stroke.runCount += 1;
    stroke.runLastPoint = { x, y };
  }

  finalizeRun() {
    const stroke = this.stroke;
    if (!stroke) return;
    if (stroke.runCount >= TUNING.combo.minToShow && stroke.runLastPoint) {
      if (this.isEndless) {
        this.state.score += stroke.runCount;
        this._syncCounterDisplay();
      }
      if (typeof this.config.playSound === 'function') this.config.playSound('ding');
      this.showCombo(stroke.runCount, stroke.runLastPoint);
    }
    stroke.runDir = null;
    stroke.runCount = 0;
    stroke.runLastPoint = null;
  }

  toFieldLocal(clientX, clientY) {
    const rect = this.fieldEl.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  checkSliceHits(prev, current) {
    const radius = TUNING.fruit.hitRadiusPx;
    const radiusSq = radius * radius;
    for (const f of this.state.fruits) {
      if (f.sliced) continue;
      const cx = f.x + TUNING.fruit.sizePx / 2;
      const cy = f.y + TUNING.fruit.sizePx / 2;
      const distSq = segmentPointDistanceSq(prev.x, prev.y, current.x, current.y, cx, cy);
      if (distSq <= radiusSq) {
        this.sliceFruit(f, prev, current);
      }
    }
  }

  // --- Slicing ---

  sliceFruit(fruit, p1, p2) {
    if (fruit.sliced) return;
    fruit.sliced = true;
    fruit.el.remove();

    const angleRad = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    const angleDeg = (angleRad * 180) / Math.PI;
    const perpX = -Math.sin(angleRad) * TUNING.physics.sliceKick;
    const perpY = Math.cos(angleRad) * TUNING.physics.sliceKick;
    const halfAngular = fruit.angularVel * TUNING.physics.halfAngularBoost;

    const halfTop = this.buildHalfElement(fruit.type, angleDeg, 'top', fruit.isHazard);
    const halfBottom = this.buildHalfElement(fruit.type, angleDeg, 'bottom', fruit.isHazard);

    halfTop.style.transform = `translate(${fruit.x}px, ${fruit.y}px) rotate(${fruit.rotation}deg)`;
    halfBottom.style.transform = `translate(${fruit.x}px, ${fruit.y}px) rotate(${fruit.rotation}deg)`;

    this.fieldEl.appendChild(halfTop);
    this.fieldEl.appendChild(halfBottom);

    fruit.halves = [
      {
        el: halfTop,
        x: fruit.x,
        y: fruit.y,
        vx: fruit.vx + perpX,
        vy: fruit.vy + perpY,
        rotation: fruit.rotation,
        angularVel: halfAngular,
      },
      {
        el: halfBottom,
        x: fruit.x,
        y: fruit.y,
        vx: fruit.vx - perpX,
        vy: fruit.vy - perpY,
        rotation: fruit.rotation,
        angularVel: -halfAngular,
      },
    ];

    const centerX = fruit.x + TUNING.fruit.sizePx / 2;
    const centerY = fruit.y + TUNING.fruit.sizePx / 2;
    this.spawnJuiceParticles(centerX, centerY, fruit.type, fruit.isHazard);

    if (this.stroke && !fruit.isHazard) {
      this.recordSliceInRun(angleRad, centerX, centerY);
    }

    if (fruit.isHazard) {
      this.fieldEl.classList.add('knife-field--shake');
      setTimeout(() => this.fieldEl && this.fieldEl.classList.remove('knife-field--shake'), 320);
      this.endRun('hazard', fruit);
    } else {
      this.handleProduceSlice(fruit, { x: centerX, y: centerY });
    }
  }

  buildHalfElement(type, cutAngleDeg, side, isHazard) {
    const wrap = document.createElement('div');
    wrap.className = `knife-fruit-half knife-fruit-half--${side}${isHazard ? ' knife-fruit-half--hazard' : ''}`;
    wrap.style.setProperty('--cut-angle', `${cutAngleDeg}deg`);
    const mask = document.createElement('div');
    mask.className = 'knife-fruit-half-mask';
    const sprite = document.createElement('div');
    sprite.className = `knife-fruit-half-sprite knife-fruit-half-sprite--${type}`;
    mask.appendChild(sprite);
    wrap.appendChild(mask);
    return wrap;
  }

  spawnJuiceParticles(cx, cy, type, isHazard) {
    const cls = isHazard ? 'knife-juice--hazard' : `knife-juice--${type}`;
    for (let i = 0; i < TUNING.juice.particleCount; i += 1) {
      const p = document.createElement('div');
      p.className = `knife-juice ${cls}`;
      const angle = Math.random() * Math.PI * 2;
      const speed = TUNING.juice.speedMin + Math.random() * TUNING.juice.speedRange;
      const dx = Math.cos(angle) * speed * 30;
      const dy = Math.sin(angle) * speed * 30;
      p.style.left = `${cx}px`;
      p.style.top = `${cy}px`;
      p.style.setProperty('--juice-dx', `${dx}px`);
      p.style.setProperty('--juice-dy', `${dy}px`);
      this.fieldEl.appendChild(p);
      setTimeout(() => p.remove(), TUNING.juice.lifetimeMs + 60);
    }
  }

  _syncCounterDisplay() {
    if (!this.slicedCountEl) return;
    this.slicedCountEl.textContent = String(this.isEndless ? this.state.score : this.state.sliced);
  }

  handleProduceSlice(fruit = null, point = null) {
    if (!this.state.isRunning) return;
    const isBonus = Boolean(fruit?.isBonus);
    const sliceDelta = isBonus ? 3 : 1;
    const scoreDelta = isBonus ? 5 : 1;

    this.state.sliced += sliceDelta;
    this.state.score += scoreDelta;
    this._syncCounterDisplay();

    if (typeof this.config.playSound === 'function') {
      this.config.playSound(isBonus ? 'ding' : 'slice');
    }

    if (isBonus && point) {
      this.showBonusFloat(this.isEndless ? '+5 רימון זהב!' : '+3 רימון זהב!', point);
    }

    if (!this.isEndless && this.state.sliced >= this.config.toSlice) {
      this.state.isRunning = false;
      if (this.spawnerId) {
        clearTimeout(this.spawnerId);
        this.spawnerId = null;
      }
      for (const id of this.pendingMultiSpawns) clearTimeout(id);
      this.pendingMultiSpawns = [];
      if (this.config.onComplete) {
        this.config.onComplete({
          score: this.state.score,
          perfect: this.state.strikes === 0,
        });
      }
    }
  }

  showBonusFloat(text, point) {
    const el = document.createElement('div');
    el.className = 'knife-combo knife-combo--bonus';
    el.textContent = text;
    el.style.left = `${point.x}px`;
    el.style.top = `${point.y}px`;
    this.fieldEl.appendChild(el);
    setTimeout(() => el.remove(), TUNING.combo.floatMs + 60);
  }

  showCombo(count, point) {
    const el = document.createElement('div');
    el.className = 'knife-combo';
    el.textContent = `קומבו! ×${count}`;
    el.style.left = `${point.x}px`;
    el.style.top = `${point.y}px`;
    this.fieldEl.appendChild(el);
    setTimeout(() => el.remove(), TUNING.combo.floatMs + 60);
  }

  updateTrailPath() {
    if (!this.stroke || !this.trailPathEl) return;
    const pts = this.stroke.points;
    if (pts.length < 2) {
      this.trailPathEl.setAttribute('d', '');
      return;
    }
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length; i += 1) {
      d += ` L ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
    }
    this.trailPathEl.setAttribute('d', d);
  }

  _renderHud() {
    const hud = this.container.querySelector('.knife-hud');
    if (!hud) return;
    const maxStrikes = Number(this.config.maxStrikes) || 3;
    const strikePips = Array.from({ length: maxStrikes })
      .map(
        (_, i) =>
          `<span class="knife-strike-pip${i < this.state.strikes ? ' knife-strike-pip--filled' : ''}" aria-hidden="true"></span>`,
      )
      .join('');

    const counterHtml = this.isEndless
      ? `<span class="knife-counter" aria-label="ניקוד">ניקוד: <span id="knife-sliced-count">${this.state.score}</span></span>`
      : `<span class="knife-counter" dir="ltr" aria-label="פירות שנחתכו"><span id="knife-sliced-count">${this.state.sliced}</span><span class="knife-counter-sep">/</span><span>${this.config.toSlice}</span></span>`;

    hud.innerHTML = `<div class="knife-strikes" aria-label="פספוסים">${strikePips}</div>${counterHtml}`;
    this.slicedCountEl = hud.querySelector('#knife-sliced-count');
    this.strikePipsEls = Array.from(hud.querySelectorAll('.knife-strike-pip'));
  }

  render() {
    this.container.innerHTML = `
      <style>${START_OVERLAY_STYLES}\n${styles}</style>
      <div class="knife-game" dir="rtl">
        <div class="knife-hud"></div>
        <div class="knife-field" id="knife-field">
          <svg class="knife-trail" aria-hidden="true">
            <path id="knife-trail-path" d=""></path>
          </svg>
        </div>
      </div>
    `;
  }

  destroy() {
    this.state.isRunning = false;
    this.state.isPaused = false;
    if (this.gameLoopId) {
      cancelAnimationFrame(this.gameLoopId);
      this.gameLoopId = null;
    }
    if (this.spawnerId) {
      clearTimeout(this.spawnerId);
      this.spawnerId = null;
    }
    for (const id of this.pendingMultiSpawns) clearTimeout(id);
    this.pendingMultiSpawns = [];

    if (this.fieldEl) {
      this.fieldEl.removeEventListener('pointerdown', this._onPointerDown);
      this.fieldEl.removeEventListener('pointermove', this._onPointerMove);
      this.fieldEl.removeEventListener('pointerup', this._onPointerUp);
      this.fieldEl.removeEventListener('pointercancel', this._onPointerUp);
    }
    window.removeEventListener('resize', this._onResize);

    if (this._removeStartOverlay) {
      this._removeStartOverlay();
      this._removeStartOverlay = null;
    }

    this.state.fruits = [];
    this.fieldEl = null;
    this.fieldRect = null;
    this.trailPathEl = null;
    this.strikePipsEls = [];
    this.slicedCountEl = null;
    this.stroke = null;
    this.container.innerHTML = '';
  }
}
