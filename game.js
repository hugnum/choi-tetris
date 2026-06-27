"use strict";

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;
const COLORS = [null, "#48d9ff", "#4b77ff", "#ff9f1c", "#f3ef38", "#63e06d", "#b45cff", "#ff4d53"];
const SHAPES = {
  I: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
  J: [[2,0,0],[2,2,2],[0,0,0]],
  L: [[0,0,3],[3,3,3],[0,0,0]],
  O: [[4,4],[4,4]],
  S: [[0,5,5],[5,5,0],[0,0,0]],
  T: [[0,6,0],[6,6,6],[0,0,0]],
  Z: [[7,7,0],[0,7,7],[0,0,0]]
};

const boardCanvas = document.getElementById("board");
const ctx = boardCanvas.getContext("2d");
const nextCanvas = document.getElementById("next");
const nextCtx = nextCanvas.getContext("2d");
const scoreEl = document.getElementById("score");
const linesEl = document.getElementById("lines");
const levelEl = document.getElementById("level");
const bestEl = document.getElementById("best");
const overlay = document.getElementById("overlay");
const overlayKicker = document.getElementById("overlayKicker");
const overlayTitle = document.getElementById("overlayTitle");
const startBtn = document.getElementById("startBtn");
const pauseBtn = document.getElementById("pauseBtn");

let arena = createMatrix(COLS, ROWS);
let player = { pos: {x: 0, y: 0}, matrix: null };
let nextPiece = null;
let bag = [];
let score = 0;
let lines = 0;
let level = 1;
let best = Number(localStorage.getItem("choiTetrisBest") || 0);
let dropCounter = 0;
let lastTime = 0;
let running = false;
let paused = false;
let animationId = null;

bestEl.textContent = best.toLocaleString();
ctx.scale(BLOCK, BLOCK);

function createMatrix(w, h) { return Array.from({length: h}, () => Array(w).fill(0)); }

function refillBag() {
  bag = Object.keys(SHAPES);
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
}

function takePiece() {
  if (!bag.length) refillBag();
  return SHAPES[bag.pop()].map(row => [...row]);
}

function collide(arenaState, subject) {
  const m = subject.matrix;
  const o = subject.pos;
  for (let y = 0; y < m.length; y++) {
    for (let x = 0; x < m[y].length; x++) {
      if (m[y][x] && (arenaState[y + o.y] && arenaState[y + o.y][x + o.x]) !== 0) return true;
    }
  }
  return false;
}

function merge() {
  player.matrix.forEach((row, y) => row.forEach((value, x) => {
    if (value) arena[y + player.pos.y][x + player.pos.x] = value;
  }));
}

function sweep() {
  let cleared = 0;
  outer: for (let y = arena.length - 1; y >= 0; y--) {
    for (let x = 0; x < arena[y].length; x++) if (arena[y][x] === 0) continue outer;
    arena.unshift(arena.splice(y, 1)[0].fill(0));
    y++;
    cleared++;
  }
  if (cleared) {
    score += [0, 100, 300, 500, 800][cleared] * level;
    lines += cleared;
    level = Math.floor(lines / 10) + 1;
    updateStats();
  }
}

function resetPlayer() {
  player.matrix = nextPiece || takePiece();
  nextPiece = takePiece();
  player.pos.y = 0;
  player.pos.x = Math.floor(COLS / 2) - Math.ceil(player.matrix[0].length / 2);
  drawNext();
  if (collide(arena, player)) endGame();
}

function move(dir) {
  if (!running || paused) return;
  player.pos.x += dir;
  if (collide(arena, player)) player.pos.x -= dir;
}

function drop(manual = false) {
  if (!running || paused) return;
  player.pos.y++;
  if (collide(arena, player)) {
    player.pos.y--;
    merge();
    sweep();
    resetPlayer();
  } else if (manual) {
    score += 1;
    updateStats();
  }
  dropCounter = 0;
}

function hardDrop() {
  if (!running || paused) return;
  let distance = 0;
  while (!collide(arena, player)) { player.pos.y++; distance++; }
  player.pos.y--;
  score += Math.max(0, distance - 1) * 2;
  merge();
  sweep();
  resetPlayer();
  updateStats();
}

function rotate() {
  if (!running || paused) return;
  const oldX = player.pos.x;
  const matrix = player.matrix;
  for (let y = 0; y < matrix.length; y++) {
    for (let x = 0; x < y; x++) [matrix[x][y], matrix[y][x]] = [matrix[y][x], matrix[x][y]];
  }
  matrix.forEach(row => row.reverse());
  let offset = 1;
  while (collide(arena, player)) {
    player.pos.x += offset;
    offset = -(offset + (offset > 0 ? 1 : -1));
    if (Math.abs(offset) > matrix[0].length) {
      matrix.forEach(row => row.reverse());
      for (let y = 0; y < matrix.length; y++) for (let x = 0; x < y; x++) [matrix[x][y], matrix[y][x]] = [matrix[y][x], matrix[x][y]];
      player.pos.x = oldX;
      return;
    }
  }
}

function drawCell(target, x, y, value, size = 1) {
  target.fillStyle = COLORS[value];
  target.fillRect(x, y, size, size);
  target.fillStyle = "rgba(255,255,255,.28)";
  target.fillRect(x, y, size, size * .1);
  target.fillRect(x, y, size * .1, size);
  target.strokeStyle = "rgba(0,0,0,.35)";
  target.lineWidth = .06;
  target.strokeRect(x + .04, y + .04, size - .08, size - .08);
}

function drawMatrix(matrix, offset, target = ctx) {
  matrix.forEach((row, y) => row.forEach((value, x) => {
    if (value) drawCell(target, x + offset.x, y + offset.y, value);
  }));
}

function draw() {
  ctx.fillStyle = "#151513";
  ctx.fillRect(0, 0, COLS, ROWS);
  ctx.strokeStyle = "rgba(236,232,220,.055)";
  ctx.lineWidth = .025;
  for (let x = 1; x < COLS; x++) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, ROWS); ctx.stroke(); }
  for (let y = 1; y < ROWS; y++) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(COLS, y); ctx.stroke(); }
  drawMatrix(arena, {x: 0, y: 0});
  if (player.matrix && running) drawMatrix(player.matrix, player.pos);
}

function drawNext() {
  nextCtx.setTransform(1,0,0,1,0,0);
  nextCtx.clearRect(0,0,nextCanvas.width,nextCanvas.height);
  if (!nextPiece) return;
  const cell = 19;
  const w = nextPiece[0].length * cell;
  const h = nextPiece.length * cell;
  nextCtx.scale(cell, cell);
  drawMatrix(nextPiece, {x: (96 - w) / cell / 2, y: (96 - h) / cell / 2}, nextCtx);
}

function update(time = 0) {
  if (!running) return;
  const delta = time - lastTime;
  lastTime = time;
  if (!paused) {
    dropCounter += delta;
    const interval = Math.max(100, 900 - (level - 1) * 70);
    if (dropCounter > interval) drop();
    draw();
  }
  animationId = requestAnimationFrame(update);
}

function updateStats() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
  if (score > best) {
    best = score;
    bestEl.textContent = best.toLocaleString();
    localStorage.setItem("choiTetrisBest", String(best));
  }
}

function startGame() {
  cancelAnimationFrame(animationId);
  arena = createMatrix(COLS, ROWS);
  score = 0; lines = 0; level = 1; bag = []; nextPiece = takePiece();
  running = true; paused = false; lastTime = performance.now(); dropCounter = 0;
  overlay.classList.add("hidden");
  pauseBtn.textContent = "Ⅱ";
  updateStats(); resetPlayer(); draw();
  animationId = requestAnimationFrame(update);
}

function endGame() {
  running = false;
  cancelAnimationFrame(animationId);
  updateStats();
  overlayKicker.textContent = "GAME OVER";
  overlayTitle.innerHTML = `${score.toLocaleString()}점<br>다시 도전?`;
  startBtn.textContent = "다시 시작";
  overlay.classList.remove("hidden");
}

function togglePause() {
  if (!running) return;
  paused = !paused;
  pauseBtn.textContent = paused ? "▶" : "Ⅱ";
  if (paused) {
    overlayKicker.textContent = "PAUSED";
    overlayTitle.innerHTML = "잠깐<br>쉬는 중";
    startBtn.textContent = "계속하기";
    overlay.classList.remove("hidden");
  } else {
    overlay.classList.add("hidden");
    lastTime = performance.now();
  }
}

function handleAction(action) {
  if (action === "left") move(-1);
  if (action === "right") move(1);
  if (action === "rotate") rotate();
  if (action === "down") drop(true);
  if (action === "drop") hardDrop();
  draw();
}

startBtn.addEventListener("click", () => paused ? togglePause() : startGame());
pauseBtn.addEventListener("click", togglePause);

const gameShell = document.querySelector(".game-shell");
gameShell.addEventListener("contextmenu", event => event.preventDefault());
gameShell.addEventListener("selectstart", event => event.preventDefault());

let holdDelay = null;
let holdRepeat = null;

function stopHold() {
  clearTimeout(holdDelay);
  clearInterval(holdRepeat);
  holdDelay = null;
  holdRepeat = null;
}

document.querySelectorAll("[data-action]").forEach(button => {
  button.addEventListener("pointerdown", e => {
    e.preventDefault();
    stopHold();
    button.setPointerCapture(e.pointerId);

    const action = button.dataset.action;
    handleAction(action);

    if (action === "left" || action === "right" || action === "down") {
      holdDelay = setTimeout(() => {
        holdRepeat = setInterval(() => handleAction(action), 65);
      }, 180);
    }
  });
  button.addEventListener("pointerup", stopHold);
  button.addEventListener("pointercancel", stopHold);
  button.addEventListener("lostpointercapture", stopHold);
});

document.addEventListener("keydown", e => {
  const actions = {ArrowLeft:"left", ArrowRight:"right", ArrowUp:"rotate", ArrowDown:"down", " ":"drop"};
  if (actions[e.key]) { e.preventDefault(); handleAction(actions[e.key]); }
  if (e.key.toLowerCase() === "p") togglePause();
});

let touchStart = null;
boardCanvas.addEventListener("touchstart", e => {
  touchStart = {x:e.touches[0].clientX, y:e.touches[0].clientY};
}, {passive:true});
boardCanvas.addEventListener("touchend", e => {
  if (!touchStart) return;
  const dx = e.changedTouches[0].clientX - touchStart.x;
  const dy = e.changedTouches[0].clientY - touchStart.y;
  if (Math.abs(dx) < 18 && Math.abs(dy) < 18) rotate();
  else if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : -1);
  else if (dy > 70) hardDrop(); else if (dy > 18) drop(true);
  touchStart = null; draw();
}, {passive:true});

draw();
