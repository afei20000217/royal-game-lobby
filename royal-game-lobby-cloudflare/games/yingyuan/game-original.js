"use strict";

const SYMBOLS = {
  captain: { name: "魅力隊長", weight: 3, character: true, pay: [0, 0, 0.07, 0.26, 1.0] },
  ace: { name: "活力王牌", weight: 4, character: true, pay: [0, 0, 0.06, 0.22, 0.82] },
  sweetheart: { name: "甜心擔當", weight: 5, character: true, pay: [0, 0, 0.05, 0.18, 0.66] },
  dancer: { name: "酷帥舞者", weight: 6, character: true, pay: [0, 0, 0.042, 0.15, 0.52] },
  megaphone: { name: "擴音器", asset: "megaphone.png", weight: 7, pay: [0, 0, 0.032, 0.115, 0.40] },
  flag: { name: "應援旗", asset: "flag.png", weight: 8, pay: [0, 0, 0.027, 0.095, 0.32] },
  sticks: { name: "加油棒", weight: 9, pay: [0, 0, 0.023, 0.08, 0.27] },
  bow: { name: "蝴蝶結", weight: 11, pay: [0, 0, 0.018, 0.06, 0.20] },
  note: { name: "音符", weight: 12, pay: [0, 0, 0.015, 0.05, 0.16] },
  bolt: { name: "閃電", weight: 13, pay: [0, 0, 0.012, 0.04, 0.13] },
  wild: { name: "Wild", weight: 2 },
  scatter: { name: "Scatter", weight: 1.5 }
};

const NORMAL = Object.keys(SYMBOLS).filter(key => !["wild", "scatter"].includes(key));
const HIGH = ["captain", "ace", "sweetheart", "dancer"];
const BETS = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
const CAPTAIN_SUPPORT_RATE = .20;
const FREE_SUPPORT_RATE = .20;
const LUCKY_RESPIN_RATE = .20;
const BASE_MULTIPLIERS = [1, 2, 3, 5, 10];
const WIN_TIERS = [
  { minimum: 200, label: "LEGENDARY WIN", asset: "game-assets/win-tiers/legendary-win.webp?v=49" },
  { minimum: 100, label: "ULTRA WIN", asset: "game-assets/win-tiers/ultra-win.webp?v=49" },
  { minimum: 50, label: "MEGA WIN", asset: "game-assets/win-tiers/mega-win.webp?v=49" },
  { minimum: 20, label: "SUPER WIN", asset: "game-assets/win-tiers/super-win.webp?v=49" },
  { minimum: 10, label: "BIG WIN", asset: "game-assets/win-tiers/big-win.webp?v=49" }
];
const ROWS = 4;
const REELS = 5;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const boardCells = [];
const backgroundMusic = document.querySelector("#backgroundMusic");
const winSound = document.querySelector("#winSound");
let lobbyPaused = false;

function startBackgroundMusic() {
  if (lobbyPaused || !backgroundMusic || !backgroundMusic.paused) return;
  backgroundMusic.play().then(() => {
    document.removeEventListener("pointerdown", startBackgroundMusic);
    document.removeEventListener("keydown", startBackgroundMusic);
  }).catch(() => undefined);
}

if (backgroundMusic) {
  backgroundMusic.volume = .45;
  backgroundMusic.loop = true;
  document.addEventListener("pointerdown", startBackgroundMusic, { passive: true });
  document.addEventListener("keydown", startBackgroundMusic);
  void startBackgroundMusic();
}

function playWinSound() {
  if (lobbyPaused || !winSound) return;
  winSound.pause();
  winSound.currentTime = 0;
  winSound.volume = 1;
  void winSound.play().catch(() => undefined);
}

const state = {
  board: [], balance: 0, betIndex: 0, win: 0, energy: 0,
  busy: true, walletReady: false, freeSpins: 0, freeMultiplier: 2, cascade: 0, inFreeRound: false,
  forceScatterSpin: false, forceScatterLock: false, freeSessionWin: 0
};

const els = {
  reels: document.querySelector("#reels"), balance: document.querySelector("#balance"),
  bet: document.querySelector("#bet"), win: document.querySelector("#win"),
  spin: document.querySelector("#spinButton"), multiplier: document.querySelector("#multiplier"),
  cascadeText: document.querySelector("#cascadeText"), message: document.querySelector("#message"),
  energyBlocks: document.querySelector("#energyBlocks"), energyCount: document.querySelector("#energyCount"),
  status: document.querySelector("#boardStatus"), modeBadge: document.querySelector("#modeBadge"),
  winCelebration: document.querySelector("#winCelebration"), winTierArt: document.querySelector("#winTierArt"),
  winTierAmount: document.querySelector("#winTierAmount"),
  freeGameIntro: document.querySelector("#freeGameIntro"),
  jackpotSummary: document.querySelector("#jackpotSummary"),
  jackpotTotalAmount: document.querySelector("#jackpotTotalAmount"),
  captainCharacter: document.querySelector(".character-captain"),
  energyWrap: document.querySelector(".energy-wrap"),
  playArea: document.querySelector(".play-area"), freeSpinsPanel: document.querySelector("#freeSpinsPanel"),
  freeSpinsCount: document.querySelector("#freeSpinsCount"),
  betDown: document.querySelector("#betDown"), betUp: document.querySelector("#betUp"),
  forceFree: document.querySelector("#forceFreeButton"),
  rules: document.querySelector("#rulesDialog"),
  rulesPageImage: document.querySelector("#rulesPageImage"),
  rulesPageCount: document.querySelector("#rulesPageCount"),
  rulesPrevious: document.querySelector("#rulesPrevious"),
  rulesNext: document.querySelector("#rulesNext")
};

function weightedChoice(reelIndex, excludeScatter = false) {
  const entries = Object.entries(SYMBOLS).filter(([key]) => {
    if (excludeScatter && key === "scatter") return false;
    return key !== "wild" || (reelIndex >= 1 && reelIndex <= 3);
  });
  const total = entries.reduce((sum, [, value]) => sum + value.weight, 0);
  let roll = Math.random() * total;
  for (const [key, value] of entries) {
    roll -= value.weight;
    if (roll <= 0) return key;
  }
  return "bolt";
}

function freshBoard() {
  return Array.from({ length: REELS }, (_, reel) => Array.from({ length: ROWS }, () => weightedChoice(reel)));
}

function forcedScatterBoard() {
  const board = Array.from({ length: REELS }, (_, reel) =>
    Array.from({ length: ROWS }, () => weightedChoice(reel, true))
  );
  const reels = Array.from({ length: REELS }, (_, reel) => reel).sort(() => Math.random() - .5).slice(0, 3);
  reels.forEach(reel => { board[reel][Math.floor(Math.random() * ROWS)] = "scatter"; });
  return board;
}

function countScatter() {
  return state.board.flat().filter(symbol => symbol === "scatter").length;
}

function scatterCells() {
  const cells = [];
  state.board.forEach((column, reel) => column.forEach((symbol, row) => {
    if (symbol === "scatter") cells.push(cellAt(reel, row));
  }));
  return cells;
}

function symbolAsset(symbol) {
  return `game-assets/symbols-centered/${symbol}.webp`;
}

function createBoardCell(reel, row) {
  const cell = document.createElement("div");
  cell.className = "symbol-cell";
  cell.dataset.reel = reel;
  cell.dataset.row = row;
  cell.style.gridColumn = String(reel + 1);
  cell.style.gridRow = String(row + 1);
  const art = document.createElement("span");
  art.className = "symbol-art";
  const img = document.createElement("img");
  img.addEventListener("error", () => {
    if (img.dataset.fallback) return;
    img.dataset.fallback = "true";
    img.src = symbolAsset("bolt");
  });
  img.draggable = false;
  img.loading = "eager";
  img.decoding = "async";
  art.append(img);
  cell.append(art);
  return cell;
}

function initializeBoard() {
  const fragment = document.createDocumentFragment();
  for (let row = 0; row < ROWS; row++) {
    for (let reel = 0; reel < REELS; reel++) {
      const cell = createBoardCell(reel, row);
      boardCells[row * REELS + reel] = cell;
      fragment.append(cell);
    }
  }
  els.reels.append(fragment);
}

function cellAt(reel, row) {
  return boardCells[row * REELS + reel];
}

function setCellSymbol(cell, symbol) {
  if (cell.dataset.symbol === symbol) return;
  const previous = cell.dataset.symbol;
  if (previous) cell.classList.remove(`symbol-${previous}`);
  cell.classList.toggle("character", Boolean(SYMBOLS[symbol].character));
  cell.classList.add(`symbol-${symbol}`);
  cell.dataset.symbol = symbol;
  const img = cell.querySelector("img");
  img.dataset.fallback = "";
  img.alt = SYMBOLS[symbol].name;
  img.src = symbolAsset(symbol);
}

function syncBoardSymbols() {
  for (let row = 0; row < ROWS; row++) {
    for (let reel = 0; reel < REELS; reel++) setCellSymbol(cellAt(reel, row), state.board[reel][row]);
  }
}

function clearCellStates() {
  boardCells.forEach(cell => cell.classList.remove("winning", "removing"));
}

function setCellState(keys, className) {
  clearCellStates();
  keys.forEach(key => {
    const [reel, row] = key.split("-").map(Number);
    cellAt(reel, row)?.classList.add(className);
  });
}

async function playArtAnimations(specs) {
  const animations = specs.map(({ art, keyframes, options }) => art.animate(keyframes, { fill: "both", ...options }));
  await Promise.all(animations.map(animation => animation.finished.catch(() => undefined)));
  animations.forEach(animation => animation.cancel());
}

function format(value) { return value.toLocaleString("zh-TW", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

function tierForWin(total, bet) {
  const multiple = total / bet;
  return WIN_TIERS.find(tier => multiple >= tier.minimum);
}

async function showWinCelebration(total, bet, { showAmount = true, duration = 2400, forceMinimumTier = false } = {}) {
  const tier = tierForWin(total, bet) || (forceMinimumTier && total > 0 ? WIN_TIERS[WIN_TIERS.length - 1] : null);
  if (!tier) return;
  els.winTierArt.src = tier.asset;
  els.winTierArt.alt = tier.label;
  els.winTierAmount.textContent = `+${format(total)}`;
  els.winTierAmount.hidden = !showAmount;
  els.winCelebration.hidden = false;
  els.winCelebration.classList.remove("is-active", "is-leaving");
  void els.winCelebration.offsetWidth;
  els.winCelebration.classList.add("is-active");
  await sleep(duration);
  els.winCelebration.classList.remove("is-active");
  els.winCelebration.classList.add("is-leaving");
  await sleep(320);
  els.winCelebration.hidden = true;
  els.winCelebration.classList.remove("is-leaving");
}

function waitForFreeGameStart() {
  return new Promise(resolve => {
    let finished = false;
    const finish = event => {
      if (event.type === "keydown" && !["Enter", " "].includes(event.key)) return;
      if (finished) return;
      finished = true;
      event.preventDefault();
      els.freeGameIntro.removeEventListener("pointerdown", finish);
      els.freeGameIntro.removeEventListener("keydown", finish);
      els.freeGameIntro.classList.remove("is-active");
      els.freeGameIntro.classList.add("is-leaving");
      setTimeout(() => {
        els.freeGameIntro.hidden = true;
        els.freeGameIntro.classList.remove("is-leaving");
        resolve();
      }, 300);
    };
    els.freeGameIntro.hidden = false;
    els.freeGameIntro.classList.remove("is-leaving");
    void els.freeGameIntro.offsetWidth;
    els.freeGameIntro.classList.add("is-active");
    els.freeGameIntro.addEventListener("pointerdown", finish);
    els.freeGameIntro.addEventListener("keydown", finish);
    els.freeGameIntro.focus({ preventScroll: true });
  });
}

function waitForJackpotSummary(total) {
  return new Promise(resolve => {
    let finished = false;
    const finish = event => {
      if (event.type === "keydown" && !["Enter", " "].includes(event.key)) return;
      if (finished) return;
      finished = true;
      event.preventDefault();
      els.jackpotSummary.removeEventListener("pointerdown", finish);
      els.jackpotSummary.removeEventListener("keydown", finish);
      els.jackpotSummary.classList.remove("is-active");
      els.jackpotSummary.classList.add("is-leaving");
      setTimeout(() => {
        els.jackpotSummary.hidden = true;
        els.jackpotSummary.classList.remove("is-leaving");
        resolve();
      }, 340);
    };
    const noWin = total <= 0;
    els.jackpotTotalAmount.textContent = noWin ? "本次未中獎" : format(total);
    els.jackpotSummary.hidden = false;
    els.jackpotSummary.classList.toggle("no-win", noWin);
    els.jackpotSummary.classList.remove("is-leaving");
    void els.jackpotSummary.offsetWidth;
    els.jackpotSummary.classList.add("is-active");
    els.jackpotSummary.addEventListener("pointerdown", finish);
    els.jackpotSummary.addEventListener("keydown", finish);
    els.jackpotSummary.focus({ preventScroll: true });
  });
}

function updateUI() {
  els.balance.textContent = format(state.balance);
  els.bet.textContent = format(BETS[state.betIndex]);
  els.win.textContent = format(state.win);
  els.energyCount.textContent = `${state.energy} / 12`;
  [...els.energyBlocks.children].forEach((block, index) => block.classList.toggle("filled", index < Math.min(state.energy, 12)));
  const free = state.freeSpins > 0 || state.inFreeRound;
  els.modeBadge.textContent = free ? "免費遊戲" : "一般遊戲";
  els.freeSpinsPanel.hidden = !free;
  els.freeSpinsCount.textContent = String(state.freeSpins);
  els.playArea.classList.toggle("free-mode", free);
  els.spin.classList.toggle("free-spin", free);
  els.betDown.disabled = state.busy || free || state.betIndex === 0;
  els.betUp.disabled = state.busy || free || state.betIndex === BETS.length - 1;
  els.spin.disabled = state.busy || !state.walletReady || (!free && state.balance < BETS[state.betIndex]);
  els.forceFree.disabled = true;
}

function setMultiplier(multiplier, cascade) {
  els.multiplier.textContent = `×${multiplier}`;
  els.cascadeText.textContent = cascade ? `第 ${cascade} 次連消` : "等待旋轉";
}

function showStatus(text) {
  els.status.textContent = text;
  els.status.getAnimations().forEach(animation => animation.cancel());
  els.status.animate([
    { opacity: 0, transform: "scale(.72)" },
    { opacity: 1, transform: "scale(1)", offset: .18 },
    { opacity: 1, transform: "scale(1)", offset: .72 },
    { opacity: 0, transform: "scale(1.12)" }
  ], { duration: 1150, easing: "ease", fill: "none" });
}

function evaluateWays() {
  const wins = [];
  const removal = new Set();
  for (const symbol of NORMAL) {
    const counts = [];
    const positions = [];
    for (let reel = 0; reel < REELS; reel++) {
      const matches = [];
      for (let row = 0; row < ROWS; row++) {
        if (state.board[reel][row] === symbol || state.board[reel][row] === "wild") matches.push(row);
      }
      if (!matches.length) break;
      counts.push(matches.length);
      positions.push(matches);
    }
    if (counts.length >= 3) {
      const ways = counts.reduce((product, count) => product * count, 1);
      wins.push({ symbol, reels: counts.length, ways, pay: SYMBOLS[symbol].pay[counts.length - 1] });
      positions.forEach((rows, reel) => rows.forEach(row => removal.add(`${reel}-${row}`)));
    }
  }
  return { wins, removal };
}

async function spinAnimation(forceScatters = false, serverBoard = null) {
  const nextBoard = serverBoard || (forceScatters ? forcedScatterBoard() : freshBoard());
  const outgoing = [];
  for (let reel = 0; reel < REELS; reel++) {
    for (let row = 0; row < ROWS; row++) {
      const cell = cellAt(reel, row);
      const spentTrigger = cell.classList.contains("free-trigger-spent");
      outgoing.push({
        art: cell.querySelector(".symbol-art"),
        keyframes: [
          { transform: "translate3d(0, 0, 0)", opacity: spentTrigger ? 0 : 1 },
          { transform: "translate3d(0, 72%, 0)", opacity: 0 }
        ],
        options: { duration: 170, delay: reel * 34 + row * 7, easing: "cubic-bezier(.45,0,.8,.35)" }
      });
    }
  }
  await playArtAnimations(outgoing);
  boardCells.forEach(cell => cell.classList.remove("free-trigger-spent"));
  state.board = nextBoard;
  syncBoardSymbols();
  const incoming = [];
  for (let reel = 0; reel < REELS; reel++) {
    for (let row = 0; row < ROWS; row++) {
      incoming.push({
        art: cellAt(reel, row).querySelector(".symbol-art"),
        keyframes: [
          { transform: "translate3d(0, -78%, 0)", opacity: 0 },
          { transform: "translate3d(0, 0, 0)", opacity: 1 }
        ],
        options: { duration: 340, delay: reel * 42 + row * 9, easing: "cubic-bezier(.18,.78,.28,1)" }
      });
    }
  }
  await playArtAnimations(incoming);
}

async function animateFreeGameSymbols() {
  const cells = scatterCells();
  if (!cells.length) return;
  clearCellStates();
  cells.forEach((cell, index) => {
    cell.style.setProperty("--trigger-delay", `${index * 45}ms`);
    cell.classList.add("free-trigger");
  });
  await sleep(1600 + Math.max(0, cells.length - 1) * 45);
  cells.forEach(cell => {
    cell.classList.remove("free-trigger");
    cell.classList.add("free-trigger-spent");
    cell.style.removeProperty("--trigger-delay");
  });
}

async function tumble(removal, serverBoard = null) {
  if (serverBoard) {
    const previous = state.board;
    state.board = serverBoard;
    clearCellStates();
    syncBoardSymbols();
    const rowHeight = els.reels.getBoundingClientRect().height / ROWS;
    const motions = [];
    for (let reel = 0; reel < REELS; reel++) for (let row = 0; row < ROWS; row++) {
      if (previous[reel]?.[row] !== serverBoard[reel][row]) motions.push({ art: cellAt(reel,row).querySelector(".symbol-art"), keyframes:[{transform:`translate3d(0, ${-rowHeight}px, 0)`,opacity:.2},{transform:"translate3d(0,0,0)",opacity:1}],options:{duration:380,delay:reel*28+row*12,easing:"cubic-bezier(.2,.72,.28,1)"} });
    }
    await playArtAnimations(motions);
    return;
  }
  const motions = [];
  const rowHeight = els.reels.getBoundingClientRect().height / ROWS;
  for (let reel = 0; reel < REELS; reel++) {
    const kept = [];
    for (let row = 0; row < ROWS; row++) {
      if (!removal.has(`${reel}-${row}`)) kept.push({ symbol: state.board[reel][row], oldRow: row });
    }
    const needed = ROWS - kept.length;
    const incoming = Array.from({ length: needed }, () => weightedChoice(reel, state.forceScatterLock));
    state.board[reel] = [...incoming, ...kept.map(item => item.symbol)];
    for (let row = 0; row < needed; row++) {
      motions.push({ reel, row, rowsToFall: needed - row + .8, incoming: true });
    }
    kept.forEach((item, index) => {
      const row = needed + index;
      const rowsToFall = row - item.oldRow;
      if (rowsToFall > 0) motions.push({ reel, row, rowsToFall, incoming: false });
    });
  }
  clearCellStates();
  syncBoardSymbols();
  const animations = [];
  for (const motion of motions) {
    const art = cellAt(motion.reel, motion.row).querySelector(".symbol-art");
    animations.push({
      art,
      keyframes: [
        { transform: `translate3d(0, ${-motion.rowsToFall * rowHeight}px, 0)`, opacity: motion.incoming ? .08 : 1 },
        { transform: "translate3d(0, 0, 0)", opacity: 1 }
      ],
      options: {
        duration: Math.min(520, 320 + motion.rowsToFall * 52),
        delay: motion.reel * 28 + (motion.incoming ? motion.row * 12 : 0),
        easing: "cubic-bezier(.2,.72,.28,1)"
      }
    });
  }
  await playArtAnimations(animations);
}

function addEnergy(amount) {
  state.energy += amount;
  updateUI();
}

async function triggerEnergy() {
  while (state.energy >= 12) {
    state.energy -= 12;
    if (state.freeSpins > 0 || state.inFreeRound) {
      const wildCount = 2 + Math.floor(Math.random() * 3);
      const candidates = [];
      state.board.forEach((column, reel) => column.forEach((symbol, row) => { if (symbol !== "scatter") candidates.push([reel, row]); }));
      candidates.sort(() => Math.random() - .5).slice(0, wildCount).forEach(([reel, row]) => state.board[reel][row] = "wild");
      state.freeSpins = Math.min(20, state.freeSpins + 2);
      state.freeMultiplier = Math.min(20, state.freeMultiplier + 2);
      syncBoardSymbols();
      showStatus("ENCORE!");
      els.message.textContent = `安可應援：+2 次免費遊戲、${wildCount} 個 Wild、倍率 +2！`;
    } else {
      const present = NORMAL.filter(symbol => state.board.flat().includes(symbol));
      if (present.length) {
        const target = present[Math.floor(Math.random() * present.length)];
        state.board = state.board.map(column => column.map(symbol => symbol === target ? "wild" : symbol));
        syncBoardSymbols();
        showStatus("全場應援!");
        els.message.textContent = `${SYMBOLS[target].name} 全部變成 Wild！`;
      }
    }
    updateUI();
    await sleep(950);
  }
}

function weightedEventAmount(options) {
  const roll = Math.random();
  let sum = 0;
  for (const [value, chance] of options) { sum += chance; if (roll < sum) return value; }
  return options.at(-1)[0];
}

async function captainWildSupport() {
  els.captainCharacter.classList.add("captain-support-active");
  const count = weightedEventAmount([[2,.5],[3,.3],[4,.15],[5,.05]]);
  const spots = [];
  state.board.forEach((column, reel) => column.forEach((symbol, row) => { if (symbol !== "scatter") spots.push([reel,row]); }));
  const targets = spots.sort(() => Math.random() - .5).slice(0, count);
  targets.forEach(([reel, row], index) => {
    const cell = cellAt(reel, row);
    cell.style.setProperty("--support-delay", `${index * 70}ms`);
    cell.classList.add("support-wild-target");
  });
  showStatus("隊長支援!");
  els.message.textContent = `魅力隊長送上 ${count} 個 Wild！`;
  await sleep(520 + Math.max(0, targets.length - 1) * 70);
  targets.forEach(([reel, row]) => state.board[reel][row] = "wild");
  syncBoardSymbols();
  targets.forEach(([reel, row], index) => {
    const cell = cellAt(reel, row);
    cell.classList.remove("support-wild-target");
    cell.style.setProperty("--support-delay", `${index * 55}ms`);
    cell.classList.add("support-wild-arrive");
  });
  await sleep(760 + Math.max(0, targets.length - 1) * 55);
  targets.forEach(([reel, row]) => {
    const cell = cellAt(reel, row);
    cell.classList.remove("support-wild-arrive");
    cell.style.removeProperty("--support-delay");
  });
  els.captainCharacter.classList.remove("captain-support-active");
  await sleep(180);
}

async function teamAssemblySupport() {
  const symbol = "sweetheart";
  const supportCharacter = document.querySelector(`.character-${symbol}`);
  supportCharacter?.classList.add("team-support-active");
  const placements = [];
  for (let reel = 0; reel < 3; reel++) {
    const availableRows = Array.from({ length: ROWS }, (_, row) => row).filter(row => !["scatter", "wild"].includes(state.board[reel][row]));
    if (availableRows.length) placements.push([reel, availableRows[Math.floor(Math.random() * availableRows.length)]]);
  }
  const extras = Math.floor(Math.random() * 3);
  const occupied = new Set(placements.map(([reel, row]) => `${reel}-${row}`));
  const extraCandidates = [];
  state.board.forEach((column, reel) => column.forEach((current, row) => {
    if (!["scatter", "wild"].includes(current) && !occupied.has(`${reel}-${row}`)) extraCandidates.push([reel, row]);
  }));
  extraCandidates.sort(() => Math.random() - .5).slice(0, extras).forEach(position => placements.push(position));
  placements.forEach(([reel, row], index) => {
    const cell = cellAt(reel, row);
    cell.style.setProperty("--support-delay", `${index * 65}ms`);
    cell.classList.add("support-team-target");
  });
  showStatus("隊員集合!");
  els.message.textContent = `甜心擔當召集隊員，綠色甜心符號加入盤面！`;
  await sleep(430 + Math.max(0, placements.length - 1) * 65);
  placements.forEach(([reel, row]) => state.board[reel][row] = symbol);
  syncBoardSymbols();
  placements.forEach(([reel, row], index) => {
    const cell = cellAt(reel, row);
    cell.classList.remove("support-team-target");
    cell.style.setProperty("--support-delay", `${index * 65}ms`);
    cell.classList.add("support-team-arrive");
  });
  await sleep(840 + Math.max(0, placements.length - 1) * 65);
  placements.forEach(([reel, row]) => {
    const cell = cellAt(reel, row);
    cell.classList.remove("support-team-arrive");
    cell.style.removeProperty("--support-delay");
  });
  supportCharacter?.classList.remove("team-support-active");
  await sleep(180);
}

async function dancerEnergySupport() {
  const supportCharacter = document.querySelector(".character-dancer");
  supportCharacter?.classList.add("dancer-support-active");
  const amount = weightedEventAmount([[3,.4],[4,.3],[5,.2],[6,.1]]);
  els.energyWrap.classList.add("support-energy-charge");
  await sleep(240);
  addEnergy(amount);
  showStatus(`應援 +${amount}`);
  els.message.textContent = `酷帥舞者補充 ${amount} 點應援值！`;
  await sleep(1050);
  els.energyWrap.classList.remove("support-energy-charge");
  supportCharacter?.classList.remove("dancer-support-active");
  await sleep(180);
}

async function runSupportEvents(wasFree) {
  if (Math.random() < CAPTAIN_SUPPORT_RATE) await captainWildSupport();
  if (!wasFree) return;
  if (Math.random() < FREE_SUPPORT_RATE) await teamAssemblySupport();
  if (Math.random() < FREE_SUPPORT_RATE) await dancerEnergySupport();
}

async function luckyRespin() {
  if (countScatter() >= 3 || evaluateWays().wins.length) return false;
  const aceCharacter = document.querySelector(".character-ace");
  aceCharacter?.classList.add("lucky-respin-active");
  els.playArea.classList.add("lucky-respin-active");
  showStatus("幸運重轉!");
  els.message.textContent = "活力王牌送上免費重轉！";
  await sleep(1050);
  aceCharacter?.classList.remove("lucky-respin-active");
  els.playArea.classList.remove("lucky-respin-active");
  await spinAnimation(false);
  return true;
}

async function resolveCascades() {
  let cascade = 0;
  let total = 0;
  while (cascade < 12) {
    const result = evaluateWays();
    if (!result.wins.length) break;
    cascade++;
    state.cascade = cascade;
    const multiplier = state.inFreeRound ? state.freeMultiplier : BASE_MULTIPLIERS[Math.min(cascade - 1, BASE_MULTIPLIERS.length - 1)];
    const baseWin = result.wins.reduce((sum, win) => sum + BETS[state.betIndex] * win.pay * win.ways, 0);
    const cascadeWin = baseWin * multiplier;
    total += cascadeWin;
    state.win += cascadeWin;
    if (state.inFreeRound) state.freeMultiplier = Math.min(20, state.freeMultiplier + 1);
    addEnergy(Math.min(cascade, 4));
    setMultiplier(multiplier, cascade);
    els.message.textContent = `${result.wins.map(win => `${SYMBOLS[win.symbol].name} ${win.ways} Ways`).join("、")}　+${format(cascadeWin)}`;
    setCellState(result.removal, "winning");
    playWinSound();
    await sleep(700);
    setCellState(result.removal, "removing");
    await sleep(280);
    await tumble(result.removal);
    await triggerEnergy();
  }
  return total;
}

function awardFreeSpins(scatterCount, wasFree) {
  if (scatterCount < 3) return 0;
  if (wasFree) return 3;
  if (scatterCount === 3) return 8;
  if (scatterCount === 4) return 10;
  return 12;
}

function forceFreeGame() {
  if (state.busy || state.freeSpins > 0) return;
  state.forceScatterSpin = true;
  state.cascade = 0;
  setMultiplier(1, 0);
  showStatus("FREE GAME!");
  els.message.textContent = "強開旋轉：必定掉落 3 個免費遊戲符號！";
  updateUI();
  void runGameSequence(350);
}

async function playRound() {
  const pendingKey = "royal-yingyuan-pending-spin";
  let pending = null;
  let pendingRaw = null;
  try {
    pendingRaw = sessionStorage.getItem(pendingKey);
    if (pendingRaw !== null) pending = JSON.parse(pendingRaw);
  } catch {
    els.message.textContent = "未完成的旋轉資料無法讀取，為避免重複扣款，請勿重新旋轉並聯絡管理員。";
    return false;
  }
  if (pendingRaw !== null && (!pending || typeof pending !== "object" || Array.isArray(pending))) {
    els.message.textContent = "未完成的旋轉資料格式異常，為避免重複扣款，請勿重新旋轉並聯絡管理員。";
    return false;
  }
  const wasFree = pending?.mode === "free" ? true : pending?.mode === "base" ? false : state.freeSpins > 0;
  state.inFreeRound = wasFree;
  if (!state.walletReady) {
    els.message.textContent = "請先登入，才能使用飛飛幣遊玩。";
    return false;
  }
  if (pending) {
    const pendingBetIndex = BETS.indexOf(Number(pending.bet));
    if (typeof pending.requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(pending.requestId) || pendingBetIndex < 0) {
      els.message.textContent = "偵測到未完成的旋轉資料異常，為避免重複扣款，請重新載入遊戲並聯絡管理員。";
      return false;
    }
    state.betIndex = pendingBetIndex;
    updateUI();
  } else {
    const selectedBet = BETS[state.betIndex];
    if (!wasFree && state.balance < selectedBet) {
      els.message.textContent = "餘額不足，請降低下注。";
      return false;
    }
    pending = { requestId: crypto.randomUUID(), bet: selectedBet, mode: wasFree ? "free" : "base" };
    try { sessionStorage.setItem(pendingKey, JSON.stringify(pending)); }
    catch {
      els.message.textContent = "無法安全保存本局識別資料，請重新載入遊戲後再試。";
      return false;
    }
  }
  const bet = BETS[state.betIndex];
  let response, result;
  try {
    response = await fetch("/api/auth/game/yingyuan/spin", { method:"POST", credentials:"same-origin", headers:{"Content-Type":"application/json"}, body:JSON.stringify(pending) });
    result = await response.json();
    if (!response.ok) throw new Error(result.error || "旋轉失敗，請稍後再試。");
  } catch (error) {
    els.message.textContent = `${error.message || "連線中斷，請重試同一局。"}（已保留本局資料；請勿更改下注或另開新局）`;
    return false;
  }
  sessionStorage.removeItem(pendingKey);
  if (!wasFree) state.win = 0;
  state.cascade = 0;
  setMultiplier(wasFree ? state.freeMultiplier : 1, 0);
  els.message.textContent = wasFree ? "免費應援開始！" : "啦啦隊，上場！";
  updateUI();
  const frames = Array.isArray(result.steps) ? result.steps : [];
  const spinFrame = frames.find(frame => frame.type === "spin");
  await spinAnimation(false, spinFrame?.grid || result.grid);
  for (const frame of frames) {
    if (frame.type === "event") {
      const previous = state.board;
      const character = frame.event === "captain" ? els.captainCharacter
        : frame.event === "ace" ? document.querySelector(".character-ace")
        : frame.event === "sweetheart" ? document.querySelector(".character-sweetheart")
        : frame.event === "dancer" ? document.querySelector(".character-dancer") : null;
      const characterClass = frame.event === "captain" ? "captain-support-active"
        : frame.event === "ace" ? "lucky-respin-active"
        : frame.event === "sweetheart" ? "team-support-active"
        : frame.event === "dancer" ? "dancer-support-active" : null;
      if (character && characterClass) character.classList.add(characterClass);
      if (frame.event === "ace") els.playArea.classList.add("lucky-respin-active");
      const changed = [];
      for (let reel=0;reel<REELS;reel++) for(let row=0;row<ROWS;row++) if(previous[reel]?.[row]!==frame.grid[reel][row]) changed.push([reel,row]);
      state.board = frame.grid; syncBoardSymbols();
      changed.forEach(([reel,row],index)=>{
        const cell=cellAt(reel,row);cell.style.setProperty("--support-delay",`${index*55}ms`);
        cell.classList.add(frame.event === "sweetheart" ? "support-team-arrive" : "support-wild-arrive");
      });
      els.message.textContent = frame.message;
      showStatus(frame.event === "encore" ? "ENCORE!" : frame.event === "ace" ? "幸運重轉!" : "隊員支援!");
      await sleep(820);
      changed.forEach(([reel,row])=>{const cell=cellAt(reel,row);cell.classList.remove("support-team-arrive","support-wild-arrive");cell.style.removeProperty("--support-delay");});
      if (character && characterClass) character.classList.remove(characterClass);
      if (frame.event === "ace") els.playArea.classList.remove("lucky-respin-active");
    } else if (frame.type === "cascade") {
      state.board = frame.grid; syncBoardSymbols();
      const removal = new Set(frame.cells.map(([reel,row]) => `${reel}-${row}`));
      state.cascade = frame.cascade;
      state.win += frame.prize;
      setMultiplier(frame.multiplier, frame.cascade);
      els.message.textContent = `${frame.wins.map(win => `${SYMBOLS[win.symbol].name} ${win.ways} Ways`).join("、")}　+${format(frame.prize)}`;
      setCellState(removal, "winning"); playWinSound(); await sleep(700);
      setCellState(removal, "removing"); await sleep(280);
      await tumble(removal, frame.nextGrid);
    } else if (frame.type === "respin") {
      await spinAnimation(false, frame.grid);
    }
  }
  const serverState = result.state || {};
  state.balance = Number(result.balance || 0);
  if (window.parent !== window) window.parent.postMessage({ type: "ROYAL_GAME_WALLET_UPDATED" }, location.origin);
  state.energy = Number(serverState.cheer || 0);
  state.freeSpins = Number(serverState.free || 0);
  state.freeMultiplier = Number(serverState.freeMult || 2);
  state.freeSessionWin = Number(serverState.freeSessionWin || (wasFree ? state.freeSessionWin + Number(result.payout || 0) : 0));
  state.win = Number(result.payout || 0);
  state.walletReady = true;
  const total = state.win;
  const awarded = Number(result.awarded || 0);
  const finish = frames.find(frame => frame.type === "finish");
  if (finish) { state.board = finish.grid; syncBoardSymbols(); }
  if (!wasFree) await showWinCelebration(total, bet);
  if (awarded) {
    await animateFreeGameSymbols();
    showStatus(wasFree ? "+3 FREE SPINS" : `${awarded} FREE SPINS`);
    els.message.textContent = wasFree ? "Scatter 再送 3 次免費遊戲！" : `獲得 ${awarded} 次免費遊戲！`;
    await sleep(wasFree ? 1000 : 550);
    if (!wasFree) await waitForFreeGameStart();
  } else if (total > 0) {
    els.message.textContent = `本局共贏得 ${format(total)}！`;
  } else {
    els.message.textContent = wasFree && state.freeSpins ? `還有 ${state.freeSpins} 次免費遊戲` : "再來一次，把應援值集滿！";
  }
  if (wasFree && state.freeSpins === 0) {
    state.freeMultiplier = 2;
    showStatus("免費遊戲結束");
    els.message.textContent = `免費遊戲總彩金 ${format(state.freeSessionWin)}，點擊畫面繼續。`;
    updateUI();
    await showWinCelebration(state.freeSessionWin, bet, { showAmount: false, duration: 2500, forceMinimumTier: true });
    await waitForJackpotSummary(state.freeSessionWin);
    state.freeSessionWin = 0;
  }
  state.inFreeRound = false;
  updateUI();
  return true;
}

async function runGameSequence(startDelay = 0) {
  if (state.busy) return;
  state.busy = true;
  updateUI();
  try {
    if (startDelay) await sleep(startDelay);
    do {
      await waitWhilePaused();
      const completed = await playRound();
      if (!completed) break;
      if (state.freeSpins > 0) { await sleep(550); await waitWhilePaused(); }
    } while (state.freeSpins > 0);
  } finally {
    state.inFreeRound = false;
    state.forceScatterSpin = false;
    state.forceScatterLock = false;
    state.busy = false;
    updateUI();
  }
}

for (let i = 0; i < 12; i++) {
  const block = document.createElement("span");
  block.className = "energy-block";
  block.style.setProperty("--block-color", i < 3 ? "#ff405a" : i < 6 ? "#24b8ff" : i < 9 ? "#40e47f" : "#ffd52f");
  els.energyBlocks.append(block);
}

state.board = Array.from({ length: REELS }, () => Array.from({ length: ROWS }, () => "bolt"));
initializeBoard();
syncBoardSymbols();
els.message.textContent = "正在連線至皇家遊戲大廳錢包…";
updateUI();
els.spin.addEventListener("click", () => { void runGameSequence(); });
els.forceFree.hidden = true;
els.betDown.addEventListener("click", () => { if (!state.busy && state.freeSpins === 0) state.betIndex = Math.max(0, state.betIndex - 1); updateUI(); });
els.betUp.addEventListener("click", () => { if (!state.busy && state.freeSpins === 0) state.betIndex = Math.min(BETS.length - 1, state.betIndex + 1); updateUI(); });
const RULES_PAGES = [
  ["game-assets/rules/rules-01-how-to-play.png", "遊戲說明，第 1 頁：基本玩法"],
  ["game-assets/rules/rules-02-symbols.png", "遊戲說明，第 2 頁：符號說明"],
  ["game-assets/rules/rules-03-free-game.png", "遊戲說明，第 3 頁：免費遊戲"],
  ["game-assets/rules/rules-04-character-skills.png", "遊戲說明，第 4 頁：角色效果"],
  ["game-assets/rules/rules-05-energy.png", "遊戲說明，第 5 頁：應援值說明"],
  ["game-assets/rules/rules-06-paytable.png", "遊戲說明，第 6 頁：賠率表"]
];
let rulesPageIndex = 0;

function renderRulesPage() {
  const [src, alt] = RULES_PAGES[rulesPageIndex];
  els.rulesPageImage.src = src;
  els.rulesPageImage.alt = alt;
  els.rulesPageCount.textContent = `${rulesPageIndex + 1} / ${RULES_PAGES.length}`;
  els.rulesPrevious.disabled = rulesPageIndex === 0;
  els.rulesNext.disabled = rulesPageIndex === RULES_PAGES.length - 1;
}

function changeRulesPage(delta) {
  const nextPage = Math.max(0, Math.min(RULES_PAGES.length - 1, rulesPageIndex + delta));
  if (nextPage === rulesPageIndex) return;
  rulesPageIndex = nextPage;
  renderRulesPage();
}

document.querySelector("#rulesButton").addEventListener("click", () => {
  rulesPageIndex = 0;
  renderRulesPage();
  els.rules.showModal();
});
document.querySelector("#closeRules").addEventListener("click", () => els.rules.close());
els.rules.addEventListener("click", event => { if (event.target === els.rules) els.rules.close(); });
els.rulesPrevious.addEventListener("click", () => changeRulesPage(-1));
els.rulesNext.addEventListener("click", () => changeRulesPage(1));
els.rules.addEventListener("keydown", event => {
  if (event.key === "ArrowLeft") changeRulesPage(-1);
  if (event.key === "ArrowRight") changeRulesPage(1);
});
renderRulesPage();

async function startCharacterAnimation(character, index) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion) return;

  const frames = Array.from(character.querySelectorAll(".character-frame"));
  const decoded = await Promise.all(frames.map(async frame => {
    try {
      await frame.decode();
      return frame.naturalWidth > 0;
    } catch {
      return frame.complete && frame.naturalWidth > 0;
    }
  }));
  if (decoded.some(ready => !ready)) return;

  const randomDelay = (minimum, maximum) => minimum + Math.random() * (maximum - minimum);

  const scheduleBlink = () => {
    window.setTimeout(() => {
      character.classList.add("is-blinking");
      window.setTimeout(() => {
        character.classList.remove("is-blinking");
        scheduleBlink();
      }, randomDelay(380, 560));
    }, randomDelay(4200 + index * 260, 9000 + index * 360));
  };

  const scheduleSmile = () => {
    window.setTimeout(() => {
      character.classList.add("is-smiling");
      window.setTimeout(() => {
        character.classList.remove("is-smiling");
        scheduleSmile();
      }, randomDelay(1800, 3000));
    }, randomDelay(5500 + index * 350, 11000 + index * 460));
  };

  scheduleBlink();
  scheduleSmile();
}

document.querySelectorAll(".background-character").forEach(startCharacterAnimation);
WIN_TIERS.forEach(tier => { const image = new Image(); image.src = tier.asset; });


async function waitWhilePaused() { while (lobbyPaused) await sleep(200); }
window.addEventListener("message", event => {
  if (event.source !== window.parent || event.origin !== location.origin || !event.data) return;
  if (event.data.type === "ROYAL_GAME_PAUSE") {
    lobbyPaused = true;
    backgroundMusic?.pause();
    if (backgroundMusic) backgroundMusic.currentTime = 0;
    winSound?.pause();
    if (winSound) winSound.currentTime = 0;
  }
  if (event.data.type === "ROYAL_GAME_RESUME") {
    lobbyPaused = false;
    void startBackgroundMusic();
    if (!state.busy) { state.busy = true; void loadWalletState(); return; }
    if (state.freeSpins > 0 && !state.busy) void runGameSequence();
  }
});

async function loadWalletState() {
  try {
    const response = await fetch("/api/auth/game/yingyuan/spin", { credentials: "same-origin", cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "無法取得帳戶狀態。");
    state.balance = Number(data.balance || 0);
    state.walletReady = true;
    state.freeSpins = Number(data.state?.free || 0);
    state.freeMultiplier = Number(data.state?.freeMult || 2);
    state.energy = Number(data.state?.cheer || 0);
    state.freeSessionWin = Number(data.state?.freeSessionWin || 0);
    const baseBet = Number(data.state?.baseBet || 100);
    state.betIndex = Math.max(0, BETS.indexOf(baseBet));
    els.message.textContent = state.freeSpins ? "免費遊戲已恢復，準備繼續應援！" : "按下 SPIN，讓應援開始！";
    state.busy = false;
    updateUI();
    if (state.freeSpins > 0 && !lobbyPaused) void runGameSequence();
  } catch (error) {
    state.walletReady = false;
    state.busy = false;
    els.message.textContent = error.message || "請先登入皇家遊戲大廳，才能使用飛飛幣遊玩。";
    updateUI();
  }
}
void loadWalletState();
