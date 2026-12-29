(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const hud = document.getElementById("hud");
  const scoreVal = document.getElementById("scoreVal");
  const bestVal = document.getElementById("bestVal");
  const timeVal = document.getElementById("timeVal");
  const speedVal = document.getElementById("speedVal");
  const comboBadge = document.getElementById("comboBadge");
  const polarityPill = document.getElementById("polarityPill");
  const polarityText = document.getElementById("polarityText");
  const shieldBar = document.getElementById("shieldBar");
  const pauseBtn = document.getElementById("pauseBtn");
  const muteBtn = document.getElementById("muteBtn");

  const startScreen = document.getElementById("startScreen");
  const instructionsScreen = document.getElementById("instructionsScreen");
  const levelScreen = document.getElementById("levelScreen");
  const pauseScreen = document.getElementById("pauseScreen");
  const levelCompleteScreen = document.getElementById("levelCompleteScreen");
  const gameOverScreen = document.getElementById("gameOverScreen");

  const startBtn = document.getElementById("startBtn");
  const instructionsBtn = document.getElementById("instructionsBtn");
  const closeInstructionsBtn = document.getElementById("closeInstructionsBtn");
  const levelSelectBtn = document.getElementById("levelSelectBtn");
  const closeLevelBtn = document.getElementById("closeLevelBtn");
  const selectedLevelTag = document.getElementById("selectedLevelTag");
  const levelCards = document.querySelectorAll(".level-card");
  const resumeBtn = document.getElementById("resumeBtn");
  const restartFromPauseBtn = document.getElementById("restartFromPauseBtn");
  const restartBtn = document.getElementById("restartBtn");
  const mainMenuBtn = document.getElementById("mainMenuBtn");
  const gameOverReason = document.getElementById("gameOverReason");
  const touchControls = document.getElementById("touchControls");
  const btnUp = document.getElementById("btnUp");
  const btnDown = document.getElementById("btnDown");
  const btnLeft = document.getElementById("btnLeft");
  const btnRight = document.getElementById("btnRight");
  const btnFlip = document.getElementById("btnFlip");
  const nextLevelBtn = document.getElementById("nextLevelBtn");
  const menuFromCompleteBtn = document.getElementById("menuFromCompleteBtn");
  const completeSubtitle = document.getElementById("completeSubtitle");
  const completeScore = document.getElementById("completeScore");
  const completeBest = document.getElementById("completeBest");
  const completeDist = document.getElementById("completeDist");

  const LEVEL_ORDER = ["easy", "normal", "pro"];
  const LEVELS = {
    easy: { label: "EASY", num: 1, baseSpeed: 300, maxSpeed: 640, shields: 4, spawnMul: 1.25, finishDist: 600, timeLimit: 120 },
    normal: { label: "NORMAL", num: 2, baseSpeed: 380, maxSpeed: 820, shields: 3, spawnMul: 1.0, finishDist: 900, timeLimit: 110 },
    pro: { label: "PRO", num: 3, baseSpeed: 480, maxSpeed: 980, shields: 2, spawnMul: 0.78, finishDist: 1200, timeLimit: 100 },
  };
  let selectedLevel = "normal";

  const finalScore = document.getElementById("finalScore");
  const finalBest = document.getElementById("finalBest");
  const finalDist = document.getElementById("finalDist");

  // Constants
  const COLORS = {
    north: "#00e5ff",
    northGlow: "rgba(0, 229, 255, 0.55)",
    south: "#ff2e93",
    southGlow: "rgba(255, 46, 147, 0.55)",
    boost: "#ffd166",
    shield: "#38f2a5",
    hazard: "#ff4d4f",
  };

  const STORAGE_KEY = "magnetic_racer_best_v1";

  // Audio synthesizer (Web Audio API, no external files)
  let audioCtx = null;
  let muted = false;

  function ensureAudio() {
    if (muted) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, endFreq, duration, type = "sine", volume = 0.08) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  const sfx = {
    flip(polarity) {
      playTone(polarity === 1 ? 320 : 240, polarity === 1 ? 640 : 480, 0.09, "triangle", 0.07);
    },
    orb(combo) {
      const base = 420 + Math.min(combo, 10) * 45;
      playTone(base, base * 1.35, 0.14, "sine", 0.09);
    },
    boost() {
      playTone(220, 880, 0.28, "sawtooth", 0.05);
    },
    hit() {
      playTone(170, 52, 0.24, "square", 0.09);
    },
    repel() {
      playTone(140, 190, 0.08, "sine", 0.03);
    },
  };

  // State
  let width = 0;
  let height = 0;
  let trackLeft = 0;
  let trackRight = 0;
  let trackWidth = 0;

  let gameState = "start"; // "start" | "playing" | "paused" | "gameover"
  let bestScore = Number(localStorage.getItem(STORAGE_KEY) || 0);
  bestVal.textContent = String(bestScore);

  const keys = { left: false, right: false, up: false, down: false };

  const player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    radius: 20,
    polarity: 1, // 1 = North (Cyan), -1 = South (Magenta)
    shields: 3,
    invuln: 0,
    tilt: 0,
    flipAnim: 0,
    trail: [],
  };

  let score = 0;
  let distance = 0;
  let timeLeft = 60;
  let speed = 380; // px/sec
  let boostTimer = 0;
  let combo = 1;
  let comboTimer = 0;
  let scrollOffset = 0;
  let spawnTimer = 0;
  let shake = 0;
  let lastTime = 0;

  let entities = [];
  let particles = [];
  let floatingTexts = [];
  let stars = [];

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    trackWidth = Math.min(540, Math.max(300, width * 0.56));
    trackLeft = (width - trackWidth) / 2;
    trackRight = trackLeft + trackWidth;

    if (player.x === 0) {
      player.x = width / 2;
    } else {
      player.x = Math.max(trackLeft + 28, Math.min(trackRight - 28, player.x));
    }
    player.y = height * 0.78;

    initStars();
  }

  function initStars() {
    stars = [];
    const count = Math.floor((width * height) / 14000);
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * width,
        y: Math.random() * height,
        size: Math.random() * 1.8 + 0.5,
        speed: Math.random() * 0.6 + 0.25,
        alpha: Math.random() * 0.5 + 0.2,
      });
    }
  }

  function resetGame() {
    const cfg = LEVELS[selectedLevel];
    score = 0;
    distance = 0;
    timeLeft = cfg.timeLimit;
    speed = cfg.baseSpeed;
    boostTimer = 0;
    combo = 1;
    comboTimer = 0;
    spawnTimer = 0.4;
    shake = 0;

    player.x = width / 2;
    player.y = height * 0.78;
    player.vx = 0;
    player.vy = 0;
    player.polarity = 1;
    player.shields = cfg.shields;
    player.invuln = 0;
    player.tilt = 0;
    player.flipAnim = 0;
    player.trail = [];

    entities = [];
    particles = [];
    floatingTexts = [];

    // Sync shield pip count with selected level
    shieldBar.innerHTML = "";
    for (let i = 0; i < cfg.shields; i++) {
      const pip = document.createElement("span");
      pip.className = "pip active";
      shieldBar.appendChild(pip);
    }

    updateHUD();
  }

  function startGame() {
    ensureAudio();
    resetGame();
    gameState = "playing";
    startScreen.classList.add("hidden");
    instructionsScreen.classList.add("hidden");
    levelScreen.classList.add("hidden");
    levelCompleteScreen.classList.add("hidden");
    pauseScreen.classList.add("hidden");
    gameOverScreen.classList.add("hidden");
    hud.classList.remove("hidden");
    if (touchControls) touchControls.classList.remove("hidden");
  }

  function completeLevel() {
    gameState = "complete";
    const cfg = LEVELS[selectedLevel];
    score += 500;
    if (score > bestScore) {
      bestScore = Math.floor(score);
      localStorage.setItem(STORAGE_KEY, String(bestScore));
    }
    sfx.orb(8);
    spawnBurst(player.x, player.y, COLORS.boost, 32, 300);

    const idx = LEVEL_ORDER.indexOf(selectedLevel);
    const hasNext = idx < LEVEL_ORDER.length - 1;
    completeSubtitle.textContent = hasNext
      ? `Level ${cfg.num} (${cfg.label}) Complete! Ready for the next track?`
      : `Champion! You conquered all Magnetic Racer levels!`;
    completeScore.textContent = String(Math.floor(score));
    completeBest.textContent = String(bestScore);
    completeDist.textContent = `${Math.floor(distance)}m`;
    nextLevelBtn.textContent = hasNext ? "NEXT LEVEL →" : "PLAY AGAIN";
    bestVal.textContent = String(bestScore);
    levelCompleteScreen.classList.remove("hidden");
  }

  function togglePause() {
    if (gameState === "playing") {
      gameState = "paused";
      if (pauseBtn) pauseBtn.textContent = "▶";
      pauseScreen.classList.remove("hidden");
    } else if (gameState === "paused") {
      gameState = "playing";
      if (pauseBtn) pauseBtn.textContent = "⏸";
      pauseScreen.classList.add("hidden");
      lastTime = performance.now();
    }
  }

  function flipPolarity() {
    if (gameState !== "playing") return;
    player.polarity *= -1;
    player.flipAnim = 1;
    sfx.flip(player.polarity);
    spawnBurst(player.x, player.y, player.polarity === 1 ? COLORS.north : COLORS.south, 10, 140);
    updatePolarityHUD();
  }

  function endGame(reason = "You crashed into a hazard!") {
    gameState = "gameover";
    if (score > bestScore) {
      bestScore = Math.floor(score);
      localStorage.setItem(STORAGE_KEY, String(bestScore));
    }
    if (gameOverReason) gameOverReason.textContent = reason;
    finalScore.textContent = String(Math.floor(score));
    finalBest.textContent = String(bestScore);
    finalDist.textContent = `${Math.floor(distance)}m`;
    bestVal.textContent = String(bestScore);
    gameOverScreen.classList.remove("hidden");
  }

  function updatePolarityHUD() {
    if (player.polarity === 1) {
      polarityPill.classList.remove("south");
      polarityPill.classList.add("north");
      polarityText.textContent = "NORTH (N)";
    } else {
      polarityPill.classList.remove("north");
      polarityPill.classList.add("south");
      polarityText.textContent = "SOUTH (S)";
    }
  }

  function updateHUD() {
    scoreVal.textContent = String(Math.floor(score));
    bestVal.textContent = String(bestScore);
    if (timeVal) {
      timeVal.textContent = `${Math.max(0, Math.ceil(timeLeft))}s`;
      timeVal.style.color = timeLeft <= 10 ? "#ff4d4f" : "";
    }
    const currentSpeed = speed + (boostTimer > 0 ? 220 : 0);
    speedVal.innerHTML = `${Math.round(currentSpeed * 0.48)} <small>km/h</small>`;
    updatePolarityHUD();

    if (combo > 1) {
      comboBadge.textContent = `x${combo}`;
      comboBadge.classList.remove("hidden");
    } else {
      comboBadge.classList.add("hidden");
    }

    const pips = shieldBar.querySelectorAll(".pip");
    pips.forEach((pip, idx) => {
      pip.classList.toggle("active", idx < player.shields);
    });
  }

  function spawnBurst(x, y, color, count = 14, maxSpeed = 220) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = Math.random() * maxSpeed + 40;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life: 0.35 + Math.random() * 0.3,
        maxLife: 0.65,
        size: 2.5 + Math.random() * 3.5,
        color,
      });
    }
  }

  function spawnFloatingText(x, y, text, color) {
    floatingTexts.push({ x, y, text, color, life: 0.75, maxLife: 0.75 });
  }

  function spawnWave() {
    const lanes = 4;
    const laneW = trackWidth / lanes;
    const randLane = () => Math.floor(Math.random() * lanes);
    const laneX = (idx) => trackLeft + laneW * idx + laneW / 2;

    // Level 1 (Easy): Guided two-step racing layout
    if (selectedLevel === "easy") {
      if (distance < 300) {
        // Step 1: Teach Magnetic Gate -> Shortcut pull-in with a simple cone to avoid
        const side = Math.random() < 0.5 ? 0 : lanes - 1;
        const sx = laneX(side);
        const safeObsLane = side === 0 ? 2 : 1;
        entities.push({
          type: "shortcut",
          x: sx,
          y: -140,
          w: laneW * 0.85,
          h: 170,
          triggered: false,
        });
        entities.push({
          type: "gate",
          x: sx,
          y: -35,
          w: laneW * 1.2,
          h: 22,
          polarity: player.polarity * -1, // Opposite polarity so pull is immediate
          isShortcutGate: true,
          triggered: false,
        });
        entities.push({
          type: "obstacle",
          kind: Math.random() < 0.5 ? "cone" : "rock",
          x: laneX(safeObsLane),
          y: -90,
          w: 32,
          h: 30,
          radius: 16,
        });
      } else {
        // Step 2: Combine static obstacles with magnetic gates & shortcuts
        const obsLane = randLane();
        const kinds = ["barrier", "rock", "cone", "block"];
        const kind = kinds[Math.floor(Math.random() * kinds.length)];
        entities.push({
          type: "obstacle",
          kind,
          x: laneX(obsLane),
          y: -50,
          w: kind === "barrier" ? laneW * 0.68 : kind === "cone" ? 28 : 42,
          h: kind === "barrier" ? 22 : kind === "cone" ? 30 : 34,
          radius: kind === "cone" ? 15 : 21,
        });
        if (Math.random() < 0.65) {
          let gateLane = (obsLane + 2) % lanes;
          entities.push({
            type: "gate",
            x: laneX(gateLane),
            y: -110,
            w: laneW * 1.35,
            h: 22,
            polarity: Math.random() < 0.5 ? 1 : -1,
            triggered: false,
          });
        }
      }
      return;
    }

    // Level 2 (Normal): Two simultaneous magnetic targets, narrow shortcuts, and dynamic hazards
    if (selectedLevel === "normal") {
      const r2 = Math.random();
      if (r2 < 0.48) {
        // Dual magnetic targets: one leads to the SHORTCUT, the other has a decoy obstacle
        const leftPol = Math.random() < 0.5 ? 1 : -1;
        const shortcutOnLeft = Math.random() < 0.5;
        const scLane = shortcutOnLeft ? 0 : lanes - 1;
        const decoyX = shortcutOnLeft ? laneX(2.5) : laneX(0.5);

        entities.push({
          type: "shortcut",
          x: laneX(scLane),
          y: -155,
          w: laneW * 0.62,
          h: 170,
          triggered: false,
        });
        entities.push({
          type: "gate",
          x: laneX(0.5),
          y: -45,
          w: laneW * 1.45,
          h: 22,
          polarity: leftPol,
          isShortcutGate: shortcutOnLeft,
          triggered: false,
        });
        entities.push({
          type: "gate",
          x: laneX(2.5),
          y: -45,
          w: laneW * 1.45,
          h: 22,
          polarity: leftPol * -1,
          isShortcutGate: !shortcutOnLeft,
          triggered: false,
        });
        entities.push({
          type: "obstacle",
          kind: "rock",
          x: decoyX,
          y: -125,
          w: 40,
          h: 34,
          radius: 20,
        });
      } else if (r2 < 0.72) {
        // Narrow shortcut paired with magnetic gate
        const side = Math.random() < 0.5 ? 0 : lanes - 1;
        const sx = laneX(side);
        entities.push({
          type: "shortcut",
          x: sx,
          y: -150,
          w: laneW * 0.54,
          h: 170,
          triggered: false,
        });
        entities.push({
          type: "gate",
          x: sx,
          y: -40,
          w: laneW * 0.95,
          h: 22,
          polarity: Math.random() < 0.5 ? 1 : -1,
          isShortcutGate: true,
          triggered: false,
        });
      } else {
        // Dynamic moving hazard: moving barrier or rotating road spinner
        if (Math.random() < 0.5) {
          entities.push({
            type: "obstacle",
            kind: "barrier",
            x: laneX(randLane()),
            y: -50,
            w: laneW * 0.65,
            h: 22,
            radius: 22,
            moving: true,
            vx: (Math.random() < 0.5 ? 1 : -1) * (135 + Math.random() * 55),
          });
        } else {
          entities.push({
            type: "obstacle",
            kind: "spinner",
            x: laneX(randLane()),
            y: -55,
            w: 58,
            h: 58,
            radius: 27,
            angle: Math.random() * Math.PI * 2,
            rotSpeed: (Math.random() < 0.5 ? 1 : -1) * (3.2 + Math.random() * 1.6),
          });
        }
      }
      return;
    }

    const r = Math.random();

    if (r < 0.36) {
      // Polarized Energy Orb (opposite polarity attracts & scores)
      const lane = randLane();
      entities.push({
        type: "orb",
        x: laneX(lane),
        y: -40,
        radius: 17,
        polarity: Math.random() < 0.5 ? 1 : -1,
      });

      // Optionally pair with a hazard in another lane
      if (Math.random() < 0.55) {
        let other = randLane();
        if (other === lane) other = (other + 1) % lanes;
        entities.push({
          type: "pylon",
          x: laneX(other),
          y: -90,
          radius: 22,
          polarity: Math.random() < 0.5 ? 1 : -1,
        });
      }
    } else if (r < 0.62) {
      // Static obstacle (road barrier, rock, cone, or block) or magnetic pylon
      const lane = randLane();
      if (Math.random() < 0.65) {
        const kinds = ["barrier", "rock", "cone", "block"];
        const kind = kinds[Math.floor(Math.random() * kinds.length)];
        entities.push({
          type: "obstacle",
          kind,
          x: laneX(lane),
          y: -50,
          w: kind === "barrier" ? laneW * 0.68 : kind === "cone" ? 28 : 42,
          h: kind === "barrier" ? 22 : kind === "cone" ? 30 : 34,
          radius: kind === "cone" ? 15 : 21,
        });
      } else {
        entities.push({
          type: "pylon",
          x: laneX(lane),
          y: -50,
          radius: 22,
          polarity: Math.random() < 0.5 ? 1 : -1,
        });
      }
    } else if (r < 0.78) {
      // Magnetic Gate spanning 2 lanes
      const startLane = Math.floor(Math.random() * (lanes - 1));
      entities.push({
        type: "gate",
        x: trackLeft + laneW * (startLane + 1),
        y: -50,
        w: laneW * 1.9,
        h: 22,
        polarity: Math.random() < 0.5 ? 1 : -1,
        triggered: false,
      });
    } else if (r < 0.88) {
      // Magnetic Shortcut System: paired gate pulls player into the shortcut road
      const side = Math.random() < 0.5 ? 0 : lanes - 1;
      const sx = laneX(side);
      const gatePol = Math.random() < 0.5 ? 1 : -1;
      entities.push({
        type: "shortcut",
        x: sx,
        y: -140,
        w: laneW * 0.82,
        h: 170,
        triggered: false,
      });
      entities.push({
        type: "gate",
        x: sx,
        y: -40,
        w: laneW * 1.15,
        h: 22,
        polarity: gatePol,
        isShortcutGate: true,
        triggered: false,
      });
    } else if (r < 0.94) {
      // Speed Boost Strip
      const lane = randLane();
      entities.push({
        type: "boost",
        x: laneX(lane),
        y: -60,
        w: laneW * 0.55,
        h: 72,
      });
    } else {
      // Shield repair orb (if damaged) or bonus orb
      const lane = randLane();
      if (player.shields < 3) {
        entities.push({
          type: "shield",
          x: laneX(lane),
          y: -40,
          radius: 16,
        });
      } else {
        entities.push({
          type: "orb",
          x: laneX(lane),
          y: -40,
          radius: 18,
          polarity: Math.random() < 0.5 ? 1 : -1,
        });
      }
    }
  }

  function update(dt) {
    if (gameState === "start") {
      // Animated racing car background on start screen
      const bgSpeed = 320;
      scrollOffset = (scrollOffset + bgSpeed * dt) % 90;
      for (const s of stars) {
        s.y += bgSpeed * s.speed * dt * 0.4;
        if (s.y > height) {
          s.y = -4;
          s.x = Math.random() * width;
        }
      }
      const t = performance.now() / 1000;
      const sway = Math.sin(t * 1.1) * (trackWidth * 0.24);
      const targetX = width / 2 + sway;
      player.tilt = Math.max(-0.22, Math.min(0.22, (targetX - player.x) * 0.015));
      player.x = targetX;
      player.y = height * 0.78;
      player.polarity = Math.sin(t * 0.7) >= 0 ? 1 : -1;
      player.trail.push({ x: player.x, y: player.y + 12, polarity: player.polarity });
      if (player.trail.length > 18) player.trail.shift();
      return;
    }

    if (gameState !== "playing") return;

    const cfg = LEVELS[selectedLevel];
    // Gradually ramp speed
    speed = Math.min(cfg.maxSpeed, speed + dt * 9);
    const activeSpeed = speed + (boostTimer > 0 ? 230 : 0);

    if (boostTimer > 0) boostTimer = Math.max(0, boostTimer - dt);
    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);
    if (player.flipAnim > 0) player.flipAnim = Math.max(0, player.flipAnim - dt * 5);
    if (shake > 0) shake = Math.max(0, shake - dt * 28);

    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 1;
    }

    // Countdown timer
    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      updateHUD();
      endGame("Time ran out! Race faster next time.");
      return;
    }

    distance += (activeSpeed * dt) / 38;
    if (distance >= cfg.finishDist) {
      completeLevel();
      return;
    }
    score += dt * 12 * (boostTimer > 0 ? 1.8 : 1);
    scrollOffset = (scrollOffset + activeSpeed * dt) % 90;

    // Smooth 4-way movement (Left, Right, Forward, Back)
    const accel = 1950;
    const maxVx = 560;
    const maxVy = 420;
    if (keys.left) player.vx -= accel * dt;
    if (keys.right) player.vx += accel * dt;
    if (!keys.left && !keys.right) {
      player.vx *= Math.pow(0.002, dt);
    }
    if (keys.up) player.vy -= accel * 0.85 * dt;
    if (keys.down) player.vy += accel * 0.85 * dt;
    if (!keys.up && !keys.down) {
      player.vy *= Math.pow(0.003, dt);
    }
    player.vx = Math.max(-maxVx, Math.min(maxVx, player.vx));
    player.vy = Math.max(-maxVy, Math.min(maxVy, player.vy));
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Track boundary walls (left/right & top/bottom)
    const margin = player.radius + 10;
    if (player.x < trackLeft + margin) {
      player.x = trackLeft + margin;
      player.vx = Math.abs(player.vx) * 0.25;
    } else if (player.x > trackRight - margin) {
      player.x = trackRight - margin;
      player.vx = -Math.abs(player.vx) * 0.25;
    }
    const minY = 90;
    const maxY = height - 60;
    if (player.y < minY) {
      player.y = minY;
      player.vy = Math.abs(player.vy) * 0.2;
    } else if (player.y > maxY) {
      player.y = maxY;
      player.vy = -Math.abs(player.vy) * 0.2;
    }

    player.tilt = Math.max(-0.35, Math.min(0.35, player.vx / 1100));

    // Trail
    player.trail.push({ x: player.x, y: player.y + 12, polarity: player.polarity });
    if (player.trail.length > 16) player.trail.shift();

    // Background stars
    for (const s of stars) {
      s.y += activeSpeed * s.speed * dt * 0.35;
      if (s.y > height) {
        s.y = -4;
        s.x = Math.random() * width;
      }
    }

    // Spawner
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnWave();
      // Frequently spawn a line of 2 golden coins to collect
      if (Math.random() < 0.65) {
        const lanes = 4;
        const laneW = trackWidth / lanes;
        const cLane = Math.floor(Math.random() * lanes);
        const cx = trackLeft + laneW * cLane + laneW / 2;
        entities.push({ type: "coin", x: cx, y: -35, radius: 13 });
        entities.push({ type: "coin", x: cx, y: -85, radius: 13 });
      }
      const baseInterval = Math.max(0.42, 1.05 - (speed - 380) / 850);
      spawnTimer = baseInterval * (0.82 + Math.random() * 0.35);
    }

    // Update entities & magnetic forces
    for (let i = entities.length - 1; i >= 0; i--) {
      const e = entities[i];
      e.y += activeSpeed * dt;

      // Dynamic moving hazards glide smoothly across track lanes
      if (e.moving) {
        e.x += e.vx * dt;
        const minX = trackLeft + e.w / 2 + 6;
        const maxX = trackRight - e.w / 2 - 6;
        if (e.x < minX) {
          e.x = minX;
          e.vx = Math.abs(e.vx);
        } else if (e.x > maxX) {
          e.x = maxX;
          e.vx = -Math.abs(e.vx);
        }
      }

      // Rotating road hazards spin smoothly
      if (e.rotSpeed) {
        e.angle = (e.angle || 0) + e.rotSpeed * dt;
      }

      if (e.type === "orb" || e.type === "pylon") {
        const dx = e.x - player.x;
        const dy = e.y - player.y;
        const dist = Math.hypot(dx, dy);

        // Magnetic influence range
        const range = e.type === "orb" ? 190 : 145;
        if (dist > 1 && dist < range && e.y < player.y + 40) {
          const samePolarity = e.polarity === player.polarity;
          const strength = (1 - dist / range) * (e.type === "orb" ? 680 : 520);

          if (e.type === "orb") {
            // Opposite polarity attracts, same gently repels
            const dir = samePolarity ? -0.4 : 1;
            player.vx += (dx / dist) * strength * dir * dt;
          } else {
            // Pylon: same polarity repels strongly (safe escape!), opposite pulls in
            const dir = samePolarity ? -1.15 : 0.7;
            player.vx += (dx / dist) * strength * dir * dt;
            if (samePolarity && dist < 95 && Math.random() < 0.08) {
              sfx.repel();
            }
          }
        }

        // Collision check
        if (dist < player.radius + e.radius) {
          if (e.type === "orb") {
            const isMatch = e.polarity !== player.polarity;
            const gain = isMatch ? 120 * combo : 60;
            score += gain;
            if (isMatch) {
              combo = Math.min(8, combo + 1);
              comboTimer = 4.0;
              spawnFloatingText(e.x, e.y, `+${gain}`, COLORS.boost);
            } else {
              spawnFloatingText(e.x, e.y, `+${gain}`, e.polarity === 1 ? COLORS.north : COLORS.south);
            }
            sfx.orb(combo);
            spawnBurst(e.x, e.y, e.polarity === 1 ? COLORS.north : COLORS.south, 16, 220);
            entities.splice(i, 1);
            continue;
          } else if (e.type === "pylon") {
            if (player.invuln <= 0) {
              player.shields -= 1;
              player.invuln = 1.2;
              combo = 1;
              comboTimer = 0;
              shake = 12;
              sfx.hit();
              spawnBurst(player.x, player.y, COLORS.hazard, 24, 280);
              spawnFloatingText(player.x, player.y - 24, "SHIELD HIT", COLORS.hazard);
              entities.splice(i, 1);
              if (player.shields <= 0) {
                updateHUD();
                endGame();
                return;
              }
              continue;
            }
          }
        }
      } else if (e.type === "gate") {
        // Magnetic Gate range force: attracts opposite polarity, repels same
        const dx = e.x - player.x;
        const dy = e.y - player.y;
        const dist = Math.hypot(dx, dy);
        const range = 200;
        e.pullActive = false;
        e.pullMatch = false;

        if (!e.triggered && dist > 1 && dist < range) {
          const isMatch = e.polarity !== player.polarity;
          const force = (1 - dist / range) * (isMatch ? 820 : 480);
          const dir = isMatch ? 1 : -1;
          player.vx += (dx / dist) * force * dir * dt;
          player.vy += (dy / dist) * force * 0.45 * dir * dt;
          e.pullActive = true;
          e.pullMatch = isMatch;
          if (Math.random() < 0.1) sfx.repel();
        }

        if (
          !e.triggered &&
          Math.abs(player.y - e.y) < 22 &&
          Math.abs(player.x - e.x) < e.w / 2
        ) {
          e.triggered = true;
          e.pullActive = false;
          const isMatch = e.polarity !== player.polarity;
          const gain = isMatch ? 200 * combo : 80;
          score += gain;
          if (isMatch) {
            combo = Math.min(8, combo + 1);
            comboTimer = 4.5;
            boostTimer = Math.max(boostTimer, 1.0);
            sfx.orb(combo + 2);
            spawnFloatingText(e.x, e.y - 14, `GATE +${gain}!`, COLORS.boost);
          } else {
            sfx.repel();
            spawnFloatingText(e.x, e.y - 14, `+${gain}`, e.polarity === 1 ? COLORS.north : COLORS.south);
          }
          spawnBurst(player.x, player.y, e.polarity === 1 ? COLORS.north : COLORS.south, 18, 220);
        }
      } else if (e.type === "shortcut" && !e.triggered) {
        if (
          Math.abs(player.x - e.x) < e.w / 2 &&
          Math.abs(player.y - e.y) < e.h / 2
        ) {
          e.triggered = true;
          score += 300;
          distance += 120;
          boostTimer = Math.max(boostTimer, 2.5);
          shake = 5;
          sfx.boost();
          spawnBurst(player.x, player.y, COLORS.shield, 24, 260);
          spawnFloatingText(player.x, e.y - 10, "SHORTCUT! +120m", COLORS.shield);
        }
      } else if (e.type === "coin") {
        // Collectible golden coin
        if (Math.hypot(e.x - player.x, e.y - player.y) < player.radius + e.radius) {
          const gain = 50 * combo;
          score += gain;
          sfx.orb(combo);
          spawnBurst(e.x, e.y, COLORS.boost, 10, 160);
          spawnFloatingText(e.x, e.y, `+${gain}`, COLORS.boost);
          entities.splice(i, 1);
          continue;
        }
      } else if (e.type === "coin") {
        ctx.save();
        ctx.translate(e.x, e.y);
        const spin = Math.abs(Math.cos(performance.now() / 180));
        ctx.shadowBlur = 12;
        ctx.shadowColor = COLORS.boost;
        ctx.fillStyle = "#facc15";
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.max(4, e.radius * spin), e.radius, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.restore();
      } else if (e.type === "obstacle") {
        // Bonus points for safely avoiding an obstacle
        if (!e.dodged && e.y > player.y + 45) {
          e.dodged = true;
          score += 25;
          spawnFloatingText(e.x, player.y + 10, "DODGE +25", COLORS.shield);
        }
        // Collision detection between player car and static obstacle
        const hitX = Math.abs(player.x - e.x) < e.w / 2 + player.radius * 0.72;
        const hitY = Math.abs(player.y - e.y) < e.h / 2 + player.radius * 0.85;
        if (hitX && hitY && player.invuln <= 0) {
          player.shields -= 1;
          player.invuln = 1.2;
          combo = 1;
          comboTimer = 0;
          shake = 14;
          sfx.hit();
          spawnBurst(e.x, e.y, COLORS.hazard, 24, 280);
          spawnFloatingText(player.x, player.y - 26, `${e.kind.toUpperCase()} HIT!`, COLORS.hazard);
          entities.splice(i, 1);
          if (player.shields <= 0) {
            updateHUD();
            endGame();
            return;
          }
          continue;
        }
      } else if (e.type === "boost") {
        if (
          Math.abs(player.x - e.x) < e.w / 2 + player.radius * 0.7 &&
          Math.abs(player.y - e.y) < e.h / 2 + player.radius * 0.7
        ) {
          boostTimer = 2.0;
          score += 150;
          shake = 5;
          sfx.boost();
          spawnBurst(e.x, e.y, COLORS.boost, 18, 250);
          spawnFloatingText(e.x, e.y, "BOOST!", COLORS.boost);
          entities.splice(i, 1);
          continue;
        }
      } else if (e.type === "shield") {
        if (Math.hypot(e.x - player.x, e.y - player.y) < player.radius + e.radius) {
          player.shields = Math.min(LEVELS[selectedLevel].shields, player.shields + 1);
          sfx.orb(5);
          spawnBurst(e.x, e.y, COLORS.shield, 18, 210);
          spawnFloatingText(e.x, e.y, "+SHIELD", COLORS.shield);
          entities.splice(i, 1);
          continue;
        }
      }

      if (e.y > height + 100) {
        entities.splice(i, 1);
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Floating texts
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const t = floatingTexts[i];
      t.y -= 55 * dt;
      t.life -= dt;
      if (t.life <= 0) floatingTexts.splice(i, 1);
    }

    updateHUD();
  }

  function draw() {
    ctx.save();

    if (shake > 0) {
      const sx = (Math.random() - 0.5) * shake;
      const sy = (Math.random() - 0.5) * shake;
      ctx.translate(sx, sy);
    }

    // Colorful Grass Background with mowing stripes
    const stripeH = 90;
    const stripeCount = Math.ceil(height / stripeH) + 2;
    for (let i = -1; i < stripeCount; i++) {
      const sy = i * stripeH + scrollOffset;
      ctx.fillStyle = i % 2 === 0 ? "#1f7a3e" : "#258f49";
      ctx.fillRect(0, sy, width, stripeH);
    }

    // Decorative roadside bushes / trees scrolling on the grass
    for (let i = -1; i < stripeCount; i++) {
      const ty = i * stripeH + scrollOffset + 32;
      const offset = (i % 2 === 0 ? 58 : 118);
      // Left trees
      if (trackLeft - offset > 18) {
        ctx.fillStyle = "#14532d";
        ctx.beginPath();
        ctx.arc(trackLeft - offset, ty + 4, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#22c55e";
        ctx.beginPath();
        ctx.arc(trackLeft - offset - 3, ty - 2, 16, 0, Math.PI * 2);
        ctx.fill();
      }
      // Right trees
      if (trackRight + offset < width - 18) {
        ctx.fillStyle = "#14532d";
        ctx.beginPath();
        ctx.arc(trackRight + offset, ty + 4, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#22c55e";
        ctx.beginPath();
        ctx.arc(trackRight + offset - 3, ty - 2, 16, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Dirt / sand outer shoulder
    ctx.fillStyle = "#d9a05b";
    ctx.fillRect(trackLeft - 30, 0, 30, height);
    ctx.fillRect(trackRight, 0, 30, height);

    // Classic Arcade Red & White Racing Borders (Curbs)
    const curbH = 30;
    const curbCount = Math.ceil(height / curbH) + 3;
    const curbOff = scrollOffset % (curbH * 2);
    for (let i = -2; i < curbCount; i++) {
      const cy = i * curbH + curbOff;
      ctx.fillStyle = i % 2 === 0 ? "#ef4444" : "#f8fafc";
      ctx.fillRect(trackLeft - 14, cy, 14, curbH);
      ctx.fillRect(trackRight, cy, 14, curbH);
    }

    // Track asphalt road surface
    const trackGrad = ctx.createLinearGradient(trackLeft, 0, trackRight, 0);
    trackGrad.addColorStop(0, "#1f2937");
    trackGrad.addColorStop(0.5, "#334155");
    trackGrad.addColorStop(1, "#1f2937");
    ctx.fillStyle = trackGrad;
    ctx.fillRect(trackLeft, 0, trackWidth, height);

    // Subtle white shoulder lines
    ctx.fillStyle = "rgba(248, 250, 252, 0.7)";
    ctx.fillRect(trackLeft + 6, 0, 3, height);
    ctx.fillRect(trackRight - 9, 0, 3, height);

    // Track lane dividers
    ctx.strokeStyle = "rgba(248, 250, 252, 0.45)";
    ctx.lineWidth = 3;
    const lanes = 4;
    const laneW = trackWidth / lanes;
    for (let i = 1; i < lanes; i++) {
      const lx = trackLeft + laneW * i;
      ctx.setLineDash([32, 58]);
      ctx.lineDashOffset = -scrollOffset;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, height);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Magnetic glowing side rails
    const railColor = player.polarity === 1 ? COLORS.north : COLORS.south;
    ctx.shadowBlur = 14;
    ctx.shadowColor = railColor;
    ctx.fillStyle = railColor;
    ctx.fillRect(trackLeft - 2, 0, 4, height);
    ctx.fillRect(trackRight - 2, 0, 4, height);
    ctx.shadowBlur = 0;

    // Entities
    for (const e of entities) {
      if (e.type === "orb") {
        const col = e.polarity === 1 ? COLORS.north : COLORS.south;
        ctx.save();
        ctx.translate(e.x, e.y);
        // Outer magnetic ring
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.3;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Core
        ctx.shadowBlur = 18;
        ctx.shadowColor = col;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        // Label N / S
        ctx.fillStyle = "#07101d";
        ctx.font = "900 14px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(e.polarity === 1 ? "N" : "S", 0, 1);
        ctx.restore();
      } else if (e.type === "pylon") {
        const col = e.polarity === 1 ? COLORS.north : COLORS.south;
        ctx.save();
        ctx.translate(e.x, e.y);

        // Hexagon hazard pylon
        ctx.fillStyle = "#1b2438";
        ctx.strokeStyle = col;
        ctx.lineWidth = 3.5;
        ctx.shadowBlur = 14;
        ctx.shadowColor = col;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI / 3) * k - Math.PI / 6;
          const px = Math.cos(a) * e.radius;
          const py = Math.sin(a) * e.radius;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        ctx.fillStyle = col;
        ctx.font = "900 14px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(e.polarity === 1 ? "N" : "S", 0, 1);
        ctx.restore();
      } else if (e.type === "gate") {
        // Magnetic Gate range force: attracts opposite polarity, repels same
        const dx = e.x - player.x;
        const dy = e.y - player.y;
        const dist = Math.hypot(dx, dy);
        const range = 200;
        e.pullActive = false;
        e.pullMatch = false;

        if (!e.triggered && dist > 1 && dist < range) {
          const isMatch = e.polarity !== player.polarity;
          const force = (1 - dist / range) * (isMatch ? 820 : 480);
          const dir = isMatch ? 1 : -1;
          player.vx += (dx / dist) * force * dir * dt;
          player.vy += (dy / dist) * force * 0.45 * dir * dt;
          e.pullActive = true;
          e.pullMatch = isMatch;
          if (Math.random() < 0.1) sfx.repel();
        }

        if (
          !e.triggered &&
          Math.abs(player.y - e.y) < 22 &&
          Math.abs(player.x - e.x) < e.w / 2
        ) {
          e.triggered = true;
          e.pullActive = false;
          const isMatch = e.polarity !== player.polarity;
          const gain = isMatch ? 200 * combo : 80;
          score += gain;
          if (isMatch) {
            combo = Math.min(8, combo + 1);
            comboTimer = 4.5;
            boostTimer = Math.max(boostTimer, 1.0);
            sfx.orb(combo + 2);
            spawnFloatingText(e.x, e.y - 14, `GATE +${gain}!`, COLORS.boost);
          } else {
            sfx.repel();
            spawnFloatingText(e.x, e.y - 14, `+${gain}`, e.polarity === 1 ? COLORS.north : COLORS.south);
          }
          spawnBurst(player.x, player.y, e.polarity === 1 ? COLORS.north : COLORS.south, 18, 220);
        }
      } else if (e.type === "shortcut" && !e.triggered) {
        if (
          Math.abs(player.x - e.x) < e.w / 2 &&
          Math.abs(player.y - e.y) < e.h / 2
        ) {
          e.triggered = true;
          score += 300;
          distance += 120;
          boostTimer = Math.max(boostTimer, 2.5);
          shake = 5;
          sfx.boost();
          spawnBurst(player.x, player.y, COLORS.shield, 24, 260);
          spawnFloatingText(player.x, e.y - 10, "SHORTCUT! +120m", COLORS.shield);
        }
      } else if (e.type === "gate") {
        const col = e.polarity === 1 ? COLORS.north : COLORS.south;

        // Glowing magnetic field zone (dual pulsing rings + soft radial glow)
        if (!e.triggered) {
          const now = performance.now();
          const pulse = (Math.sin(now / 160) + 1) / 2;
          ctx.save();
          const fieldGrad = ctx.createRadialGradient(e.x, e.y, 10, e.x, e.y, 155);
          fieldGrad.addColorStop(0, e.polarity === 1 ? "rgba(0, 229, 255, 0.24)" : "rgba(255, 46, 147, 0.24)");
          fieldGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
          ctx.fillStyle = fieldGrad;
          ctx.beginPath();
          ctx.arc(e.x, e.y, 155, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = col;
          ctx.lineWidth = 2;
          ctx.globalAlpha = 0.22 + pulse * 0.22;
          ctx.setLineDash([12, 10]);
          ctx.lineDashOffset = -(now / 25);
          ctx.beginPath();
          ctx.arc(e.x, e.y, 95 + pulse * 30, 0, Math.PI * 2);
          ctx.stroke();

          ctx.globalAlpha = 0.14 + (1 - pulse) * 0.18;
          ctx.beginPath();
          ctx.arc(e.x, e.y, 130 + pulse * 38, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        // Animated attraction lines + electric sparks when player is in range
        if (e.pullActive) {
          ctx.save();
          const now = performance.now();
          const tetherCol = e.pullMatch ? col : COLORS.hazard;
          ctx.strokeStyle = tetherCol;
          ctx.shadowBlur = 18;
          ctx.shadowColor = tetherCol;

          // Multi-strand animated electric arc lines
          for (let s = -1; s <= 1; s++) {
            ctx.lineWidth = s === 0 ? (e.pullMatch ? 4 : 2.5) : 1.5;
            ctx.globalAlpha = s === 0 ? 0.95 : 0.45;
            if (!e.pullMatch) ctx.setLineDash([8, 6]);
            ctx.beginPath();
            ctx.moveTo(e.x, e.y);
            const midX = (e.x + player.x) / 2 + Math.sin(now / 32 + s * 2.1) * (16 + Math.abs(s) * 8);
            const midY = (e.y + player.y) / 2 + Math.cos(now / 32 + s * 2.1) * 10;
            ctx.quadraticCurveTo(midX, midY, player.x, player.y);
            ctx.stroke();
          }
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;

          // Flowing electric beads along the main attraction line
          for (let b = 0; b < 2; b++) {
            const t = ((now + b * 220) % 440) / 440;
            const bt = e.pullMatch ? 1 - t : t;
            const midX = (e.x + player.x) / 2 + Math.sin(now / 32) * 16;
            const midY = (e.y + player.y) / 2 + Math.cos(now / 32) * 10;
            const bx = (1 - bt) * (1 - bt) * e.x + 2 * (1 - bt) * bt * midX + bt * bt * player.x;
            const by = (1 - bt) * (1 - bt) * e.y + 2 * (1 - bt) * bt * midY + bt * bt * player.y;
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }

          // Electric particles near the pull zone
          if (Math.random() < 0.35) {
            particles.push({
              x: (e.x + player.x) / 2 + (Math.random() - 0.5) * 30,
              y: (e.y + player.y) / 2 + (Math.random() - 0.5) * 30,
              vx: (Math.random() - 0.5) * 90,
              vy: (Math.random() - 0.5) * 90,
              life: 0.22,
              maxLife: 0.22,
              size: 2.5,
              color: tetherCol,
            });
          }

          ctx.shadowBlur = 0;
          ctx.fillStyle = tetherCol;
          ctx.font = "800 11px 'Segoe UI', sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(e.pullMatch ? "⚡ MAGNET PULL" : "⚡ REPEL", player.x, player.y - 46);
          ctx.restore();
        }

        ctx.save();
        ctx.translate(e.x, e.y);
        // Glowing energy bar across lanes
        ctx.shadowBlur = 18;
        ctx.shadowColor = col;
        ctx.fillStyle = col;
        ctx.globalAlpha = e.triggered ? 0.25 : 0.85;
        ctx.fillRect(-e.w / 2, -5, e.w, 10);
        // Left & right gate posts
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(-e.w / 2 - 8, -14, 14, 28);
        ctx.fillRect(e.w / 2 - 6, -14, 14, 28);
        ctx.shadowBlur = 0;
        // Center polarity badge
        ctx.fillStyle = "#07101d";
        ctx.strokeStyle = col;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.font = "900 13px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(e.polarity === 1 ? "N" : "S", 0, 1);
        ctx.restore();
      } else if (e.type === "shortcut") {
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.fillStyle = "rgba(56, 242, 165, 0.22)";
        ctx.strokeStyle = COLORS.shield;
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 8]);
        ctx.fillRect(-e.w / 2, -e.h / 2, e.w, e.h);
        ctx.strokeRect(-e.w / 2, -e.h / 2, e.w, e.h);
        ctx.setLineDash([]);
        ctx.fillStyle = COLORS.shield;
        ctx.font = "900 13px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("SHORTCUT", 0, -10);
        ctx.font = "900 16px 'Segoe UI', sans-serif";
        ctx.fillText("▲▲▲", 0, 12);
        ctx.restore();
      } else if (e.type === "coin") {
        // Collectible golden coin
        if (Math.hypot(e.x - player.x, e.y - player.y) < player.radius + e.radius) {
          const gain = 50 * combo;
          score += gain;
          sfx.orb(combo);
          spawnBurst(e.x, e.y, COLORS.boost, 10, 160);
          spawnFloatingText(e.x, e.y, `+${gain}`, COLORS.boost);
          entities.splice(i, 1);
          continue;
        }
      } else if (e.type === "coin") {
        ctx.save();
        ctx.translate(e.x, e.y);
        const spin = Math.abs(Math.cos(performance.now() / 180));
        ctx.shadowBlur = 12;
        ctx.shadowColor = COLORS.boost;
        ctx.fillStyle = "#facc15";
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.max(4, e.radius * spin), e.radius, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.restore();
      } else if (e.type === "obstacle") {
        // Bonus points for safely avoiding an obstacle
        if (!e.dodged && e.y > player.y + 45) {
          e.dodged = true;
          score += 25;
          spawnFloatingText(e.x, player.y + 10, "DODGE +25", COLORS.shield);
        }
        // Collision detection between player car and static obstacle
        const hitX = Math.abs(player.x - e.x) < e.w / 2 + player.radius * 0.72;
        const hitY = Math.abs(player.y - e.y) < e.h / 2 + player.radius * 0.85;
        if (hitX && hitY && player.invuln <= 0) {
          player.shields -= 1;
          player.invuln = 1.2;
          combo = 1;
          comboTimer = 0;
          shake = 14;
          sfx.hit();
          spawnBurst(e.x, e.y, COLORS.hazard, 24, 280);
          spawnFloatingText(player.x, player.y - 26, `${e.kind.toUpperCase()} HIT!`, COLORS.hazard);
          entities.splice(i, 1);
          if (player.shields <= 0) {
            updateHUD();
            endGame();
            return;
          }
          continue;
        }
      } else if (e.type === "coin") {
        // Collectible golden coin
        if (Math.hypot(e.x - player.x, e.y - player.y) < player.radius + e.radius) {
          const gain = 50 * combo;
          score += gain;
          sfx.orb(combo);
          spawnBurst(e.x, e.y, COLORS.boost, 10, 160);
          spawnFloatingText(e.x, e.y, `+${gain}`, COLORS.boost);
          entities.splice(i, 1);
          continue;
        }
      } else if (e.type === "coin") {
        ctx.save();
        ctx.translate(e.x, e.y);
        const spin = Math.abs(Math.cos(performance.now() / 180));
        ctx.shadowBlur = 12;
        ctx.shadowColor = COLORS.boost;
        ctx.fillStyle = "#facc15";
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.max(4, e.radius * spin), e.radius, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.restore();
      } else if (e.type === "obstacle") {
        // Bonus points for safely avoiding an obstacle
        if (!e.dodged && e.y > player.y + 45) {
          e.dodged = true;
          score += 25;
          spawnFloatingText(e.x, player.y + 10, "DODGE +25", COLORS.shield);
        }
        ctx.save();
        ctx.translate(e.x, e.y);
        if (e.kind === "barrier") {
          // Red & white striped road barrier
          ctx.fillStyle = "#1f2937";
          ctx.fillRect(-e.w / 2 - 4, -e.h / 2, 6, e.h + 4);
          ctx.fillRect(e.w / 2 - 2, -e.h / 2, 6, e.h + 4);
          const stripes = 6;
          const sw = e.w / stripes;
          for (let s = 0; s < stripes; s++) {
            ctx.fillStyle = s % 2 === 0 ? "#ef4444" : "#f8fafc";
            ctx.fillRect(-e.w / 2 + s * sw, -e.h / 2, sw, e.h - 4);
          }
          ctx.strokeStyle = "#0f172a";
          ctx.lineWidth = 2;
          ctx.strokeRect(-e.w / 2, -e.h / 2, e.w, e.h - 4);
        } else if (e.kind === "rock") {
          // Angular boulder rock
          ctx.fillStyle = "#64748b";
          ctx.strokeStyle = "#334155";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(-20, 4);
          ctx.lineTo(-14, -15);
          ctx.lineTo(4, -18);
          ctx.lineTo(20, -6);
          ctx.lineTo(16, 14);
          ctx.lineTo(-8, 16);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#94a3b8";
          ctx.beginPath();
          ctx.moveTo(-10, -10);
          ctx.lineTo(3, -13);
          ctx.lineTo(10, -3);
          ctx.lineTo(-4, 0);
          ctx.closePath();
          ctx.fill();
        } else if (e.kind === "cone") {
          // Bright orange traffic cone
          ctx.fillStyle = "#334155";
          ctx.fillRect(-14, 8, 28, 7);
          ctx.fillStyle = "#f97316";
          ctx.beginPath();
          ctx.moveTo(0, -16);
          ctx.lineTo(12, 10);
          ctx.lineTo(-12, 10);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#f8fafc";
          ctx.beginPath();
          ctx.moveTo(-4, -5);
          ctx.lineTo(4, -5);
          ctx.lineTo(7, 2);
          ctx.lineTo(-7, 2);
          ctx.closePath();
          ctx.fill();
        } else if (e.kind === "spinner") {
          // Rotating 4-blade road hazard
          ctx.rotate(e.angle || 0);
          ctx.shadowBlur = 14;
          ctx.shadowColor = COLORS.hazard;
          for (let b = 0; b < 4; b++) {
            ctx.rotate(Math.PI / 2);
            ctx.fillStyle = b % 2 === 0 ? "#ef4444" : "#facc15";
            ctx.fillRect(-5, -e.radius, 10, e.radius * 2);
          }
          ctx.shadowBlur = 0;
          ctx.fillStyle = "#0f172a";
          ctx.strokeStyle = "#f8fafc";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(0, 0, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          // Yellow & black hazard block
          ctx.fillStyle = "#facc15";
          ctx.strokeStyle = "#111827";
          ctx.lineWidth = 3;
          ctx.fillRect(-e.w / 2, -e.h / 2, e.w, e.h);
          ctx.strokeRect(-e.w / 2, -e.h / 2, e.w, e.h);
          ctx.fillStyle = "#111827";
          ctx.fillRect(-e.w / 2 + 4, -4, e.w - 8, 8);
        }
        ctx.restore();
      } else if (e.type === "boost") {
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.fillStyle = "rgba(255, 209, 102, 0.16)";
        ctx.strokeStyle = COLORS.boost;
        ctx.lineWidth = 2;
        ctx.fillRect(-e.w / 2, -e.h / 2, e.w, e.h);
        ctx.strokeRect(-e.w / 2, -e.h / 2, e.w, e.h);

        // Chevrons
        ctx.strokeStyle = COLORS.boost;
        ctx.lineWidth = 3;
        for (let c = -1; c <= 1; c++) {
          const cy = c * 18;
          ctx.beginPath();
          ctx.moveTo(-14, cy + 7);
          ctx.lineTo(0, cy - 7);
          ctx.lineTo(14, cy + 7);
          ctx.stroke();
        }
        ctx.restore();
      } else if (e.type === "shield") {
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.shadowBlur = 16;
        ctx.shadowColor = COLORS.shield;
        ctx.fillStyle = COLORS.shield;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#062018";
        ctx.font = "900 16px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("+", 0, 1);
        ctx.restore();
      }
    }

    // Player trail
    for (let i = 0; i < player.trail.length; i++) {
      const t = player.trail[i];
      const frac = (i + 1) / player.trail.length;
      const col = t.polarity === 1 ? "0, 229, 255" : "255, 46, 147";
      ctx.fillStyle = `rgba(${col}, ${frac * 0.35})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y + (player.trail.length - i) * 3.5, 14 * frac, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player ship
    drawPlayer();

    // Particles
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating score popups
    for (const t of floatingTexts) {
      ctx.globalAlpha = Math.max(0, t.life / t.maxLife);
      ctx.fillStyle = t.color;
      ctx.font = "800 16px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;

    // Level 1 guided 2-step tutorial banner
    if (gameState === "playing" && selectedLevel === "easy") {
      const msg = distance < 300
        ? "STEP 1: Use Magnetic Gates (SPACE) to pull into the SHORTCUT!"
        : "STEP 2: Dodge static obstacles & reach the 600m finish line!";
      ctx.save();
      ctx.fillStyle = "rgba(8, 13, 25, 0.78)";
      const bw = Math.min(trackWidth - 20, 480);
      const bx = width / 2 - bw / 2;
      ctx.fillRect(bx, 74, bw, 30);
      ctx.strokeStyle = distance < 300 ? COLORS.north : COLORS.boost;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, 74, bw, 30);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "700 12px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(msg, width / 2, 89);
      ctx.restore();
    }

    ctx.restore();
  }

  function drawPlayer() {
    if (player.invuln > 0 && Math.floor(player.invuln * 14) % 2 === 0) {
      return;
    }

    const col = player.polarity === 1 ? COLORS.north : COLORS.south;

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.tilt);

    // Flip pulse ring
    if (player.flipAnim > 0) {
      ctx.strokeStyle = col;
      ctx.globalAlpha = player.flipAnim * 0.7;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 30 + (1 - player.flipAnim) * 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Headlight glow cones
    const beamGrad = ctx.createLinearGradient(0, -32, 0, -92);
    beamGrad.addColorStop(0, "rgba(255, 250, 210, 0.35)");
    beamGrad.addColorStop(1, "rgba(255, 250, 210, 0)");
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(-12, -30);
    ctx.lineTo(-28, -92);
    ctx.lineTo(-2, -92);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(12, -30);
    ctx.lineTo(2, -92);
    ctx.lineTo(28, -92);
    ctx.closePath();
    ctx.fill();

    // Neon polarity underglow
    ctx.shadowBlur = 24;
    ctx.shadowColor = col;

    // Wheels (4 racing tires)
    ctx.fillStyle = "#0f172a";
    const wheels = [
      [-19, -20],
      [13, -20],
      [-20, 8],
      [14, 8],
    ];
    for (const [wx, wy] of wheels) {
      ctx.fillRect(wx, wy, 6, 14);
    }

    // Main car body (aerodynamic sports car)
    const bodyGrad = ctx.createLinearGradient(-18, 0, 18, 0);
    bodyGrad.addColorStop(0, "#1e293b");
    bodyGrad.addColorStop(0.5, "#f8fafc");
    bodyGrad.addColorStop(1, "#1e293b");
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.quadraticCurveTo(15, -30, 17, -14);
    ctx.lineTo(18, 18);
    ctx.quadraticCurveTo(17, 29, 10, 30);
    ctx.lineTo(-10, 30);
    ctx.quadraticCurveTo(-17, 29, -18, 18);
    ctx.lineTo(-17, -14);
    ctx.quadraticCurveTo(-15, -30, 0, -34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Center racing stripe
    ctx.fillStyle = col;
    ctx.fillRect(-3.5, -31, 7, 58);

    // Tinted windshield & cabin
    ctx.fillStyle = "#0b1220";
    ctx.beginPath();
    ctx.moveTo(-11, -10);
    ctx.quadraticCurveTo(0, -18, 11, -10);
    ctx.lineTo(9, 10);
    ctx.quadraticCurveTo(0, 14, -9, 10);
    ctx.closePath();
    ctx.fill();

    // Windshield highlight
    ctx.fillStyle = "rgba(186, 230, 253, 0.32)";
    ctx.beginPath();
    ctx.moveTo(-9, -9);
    ctx.quadraticCurveTo(0, -15, 9, -9);
    ctx.lineTo(6, -2);
    ctx.lineTo(-6, -2);
    ctx.closePath();
    ctx.fill();

    // Rear spoiler
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.5;
    ctx.fillRect(-19, 24, 38, 6);
    ctx.strokeRect(-19, 24, 38, 6);

    // Headlights
    ctx.fillStyle = "#fef9c3";
    ctx.fillRect(-13, -29, 6, 3);
    ctx.fillRect(7, -29, 6, 3);

    // Brake / tail lights (glow brighter when reversing/braking)
    ctx.fillStyle = keys.down ? "#ff2222" : "#ef4444";
    ctx.shadowBlur = keys.down ? 16 : 6;
    ctx.shadowColor = "#ff2222";
    ctx.fillRect(-14, 28, 7, 3);
    ctx.fillRect(7, 28, 7, 3);
    ctx.shadowBlur = 0;

    // Crisp N/S polarity badge on the roof
    ctx.fillStyle = "#07101d";
    ctx.beginPath();
    ctx.arc(0, 2, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.font = "900 10px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(player.polarity === 1 ? "N" : "S", 0, 2.5);

    ctx.restore();
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
    lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  // Events
  window.addEventListener("resize", resize);

  window.addEventListener("keydown", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = true;
    if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = true;
    if (e.code === "ArrowUp" || e.code === "KeyW") {
      e.preventDefault();
      keys.up = true;
    }
    if (e.code === "ArrowDown" || e.code === "KeyS") {
      e.preventDefault();
      keys.down = true;
    }

    if (e.code === "Space" || e.code === "ShiftLeft" || e.code === "ShiftRight") {
      e.preventDefault();
      if (gameState === "playing") flipPolarity();
      else if (gameState === "start") startGame();
      else if (gameState === "gameover") startGame();
    }

    if (e.code === "KeyP" || e.code === "Escape") {
      togglePause();
    }

    if (e.code === "KeyM") {
      muted = !muted;
      muteBtn.textContent = muted ? "🔇" : "🔊";
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = false;
    if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = false;
    if (e.code === "ArrowUp" || e.code === "KeyW") keys.up = false;
    if (e.code === "ArrowDown" || e.code === "KeyS") keys.down = false;
  });

  // Simple touch/click support
  canvas.addEventListener("pointerdown", (e) => {
    if (gameState !== "playing") return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    if (x < width * 0.32) keys.left = true;
    else if (x > width * 0.68) keys.right = true;
    else flipPolarity();
  });

  window.addEventListener("pointerup", () => {
    keys.left = false;
    keys.right = false;
  });

  startBtn.addEventListener("click", startGame);
  instructionsBtn.addEventListener("click", () => {
    startScreen.classList.add("hidden");
    instructionsScreen.classList.remove("hidden");
  });
  closeInstructionsBtn.addEventListener("click", () => {
    instructionsScreen.classList.add("hidden");
    startScreen.classList.remove("hidden");
  });
  levelSelectBtn.addEventListener("click", () => {
    startScreen.classList.add("hidden");
    levelScreen.classList.remove("hidden");
  });
  closeLevelBtn.addEventListener("click", () => {
    levelScreen.classList.add("hidden");
    startScreen.classList.remove("hidden");
  });
  levelCards.forEach((card) => {
    card.addEventListener("click", () => {
      selectedLevel = card.dataset.level;
      levelCards.forEach((c) => c.classList.toggle("active", c === card));
      selectedLevelTag.textContent = `LEVEL: ${LEVELS[selectedLevel].label}`;
    });
  });
  nextLevelBtn.addEventListener("click", () => {
    const idx = LEVEL_ORDER.indexOf(selectedLevel);
    if (idx < LEVEL_ORDER.length - 1) {
      selectedLevel = LEVEL_ORDER[idx + 1];
    } else {
      selectedLevel = LEVEL_ORDER[0];
    }
    levelCards.forEach((c) => c.classList.toggle("active", c.dataset.level === selectedLevel));
    selectedLevelTag.textContent = `LEVEL: ${LEVELS[selectedLevel].label}`;
    startGame();
  });
  menuFromCompleteBtn.addEventListener("click", () => {
    levelCompleteScreen.classList.add("hidden");
    hud.classList.add("hidden");
    gameState = "start";
    startScreen.classList.remove("hidden");
  });
  resumeBtn.addEventListener("click", togglePause);
  if (pauseBtn) pauseBtn.addEventListener("click", togglePause);
  restartFromPauseBtn.addEventListener("click", startGame);
  restartBtn.addEventListener("click", startGame);
  if (mainMenuBtn) {
    mainMenuBtn.addEventListener("click", () => {
      gameOverScreen.classList.add("hidden");
      hud.classList.add("hidden");
      gameState = "start";
      startScreen.classList.remove("hidden");
    });
  }

  muteBtn.addEventListener("click", () => {
    muted = !muted;
    muteBtn.textContent = muted ? "🔇" : "🔊";
  });

  // Mobile touch control buttons
  function bindHoldButton(btn, keyName) {
    if (!btn) return;
    const set = (val) => (e) => {
      e.preventDefault();
      keys[keyName] = val;
    };
    btn.addEventListener("pointerdown", set(true));
    btn.addEventListener("pointerup", set(false));
    btn.addEventListener("pointercancel", set(false));
    btn.addEventListener("pointerleave", set(false));
  }
  bindHoldButton(btnLeft, "left");
  bindHoldButton(btnRight, "right");
  bindHoldButton(btnUp, "up");
  bindHoldButton(btnDown, "down");
  if (btnFlip) {
    btnFlip.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      flipPolarity();
    });
  }

  // Boot
  resize();
  lastTime = performance.now();
  requestAnimationFrame(loop);
})();
