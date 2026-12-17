if(window.self!==window.top)document.body.classList.add("is-embedded");
const localSpin = spin;
const localBuyFeature = buyFeature;
let sharedRoundLock = false;
let pendingServerRequest = null;
const baseWalletUI = ui;

ui = function () {
  baseWalletUI();
  if (sharedRoundLock) {
    ['#spin', '#buyFeature', '#auto', '#hudBetDown', '#hudBetUp'].forEach(id => {
      const button = $(id);
      if (button) button.disabled = true;
    });
  }
};

async function callShanhaijing(action) {
  if (!pendingServerRequest || pendingServerRequest.action !== action ||
      pendingServerRequest.bet !== bet || pendingServerRequest.ante !== ante) {
    pendingServerRequest = { requestId: crypto.randomUUID(), action, bet, ante };
  }
  const response = await fetch('/api/auth/game/shanhaijing/spin', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(pendingServerRequest)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || '伺服器結算失敗，請稍後再試。');
  pendingServerRequest = null;
  return result;
}

function applyServerRound(result, includeBoard = true, baseline = null) {
  const state = result.state;
  if (!state) throw new Error('伺服器回傳的遊戲狀態無效。');
  const oldStake = baseline?.totalStake ?? wallet.totalStake, oldWon = baseline?.totalWon ?? wallet.totalWon;
  balance = cents(result.balance);
  wallet.balance = balance;
  wallet.totalStake = cents(oldStake + Number(result.charged || 0));
  wallet.totalWon = cents(oldWon + Number(result.payout || 0));
  bet = Number(state.bet || bet);
  ante = Boolean(state.ante);
  freeSpins = Number(state.freeSpins || 0);
  featureSpinLimit = Number(state.featureSpinLimit || 0);
  globalMultiplier = Number(state.globalMultiplier || 0);
  featureWin = cents(state.featureWin || 0);
  lockedOrbs = Array.isArray(state.lockedOrbs) ? state.lockedOrbs.map(lock => ({ ...lock, symbol: { ...lock.symbol } })) : [];
  spinId = Number(state.spinId || 0);
  if (gameMode !== state.mode) enter(state.mode);
  else gameMode = state.mode;
  featureSpinRetryAvailable = false;
  if (includeBoard && Array.isArray(result.board) && result.board.length === COLS * ROWS) {
    board = result.board.map(symbol => symbol ? { ...symbol, uid: symbol.uid || crypto.randomUUID() } : null);
    render();
  }
  roundWin = cents(result.payout || 0);
  baseWin = cents(result.baseWin || 0);
  saveWallet();
  ui();
}

async function loadServerState() {
  walletReady = false;
  ui();
  try {
    const response = await fetch('/api/auth/game/shanhaijing/spin', { credentials: 'same-origin', cache: 'no-store' });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || '無法載入遊戲帳戶。');
    balance = cents(result.balance);
    wallet.balance = balance;
    const state = result.state || {};
    bet = Number(state.bet || bet);
    ante = Boolean(state.ante);
    freeSpins = Number(state.freeSpins || 0);
    featureSpinLimit = Number(state.featureSpinLimit || 0);
    globalMultiplier = Number(state.globalMultiplier || 0);
    featureWin = cents(state.featureWin || 0);
    lockedOrbs = Array.isArray(state.lockedOrbs) ? state.lockedOrbs : [];
    spinId = Number(state.spinId || 0);
    if (state.mode && state.mode !== gameMode) enter(state.mode);
    featureSpinRetryAvailable = state.mode !== 'base';
    autoPlay = state.mode !== 'base';
    walletReady = true;
    status('已載入帳戶飛飛幣與遊戲進度。');
    if (state.mode !== 'base' && freeSpins > 0) setTimeout(() => spin(true), 350);
  } catch (error) {
    walletReady = false;
    status(error.message || '無法連線至遊戲伺服器，請返回大廳後重試。');
  }
  ui();
}

/* The game script starts its account request immediately. Wait for that
   initialization, then replace its display-only balance with the persisted
   server wallet and feature state before enabling any play controls. */
const previousAssetsReady = window.gameAssetsReady;
walletReady = false;
window.gameAssetsReady = (async () => {
  await previousAssetsReady;
  await loadServerState();
})();

spin = async function (automatic = false) {
  if (sharedRoundLock || !walletReady || spinning || (!automatic && gameMode !== 'base' && !featureSpinRetryAvailable)) return;
  sharedRoundLock = true;
  ui();
  try {
    const baseline = { totalStake: wallet.totalStake, totalWon: wallet.totalWon };
    const result = await callShanhaijing('spin');
    gameRng = seededRandom(result.seed);
    await localSpin(automatic);
    applyServerRound(result, true, baseline);
    if (result.payout > 0) status(`本局伺服器派彩 ${money(result.payout)}，已存入共用錢包。`);
  } catch (error) {
    if (gameMode !== 'base') featureSpinRetryAvailable = true;
    status(error.message || '伺服器結算失敗，請重試。');
  } finally {
    gameRng = null;
    sharedRoundLock = false;
    ui();
  }
};

buyFeature = async function () {
  if (sharedRoundLock || !walletReady || spinning || gameMode !== 'base') return;
  sharedRoundLock = true;
  ui();
  try {
    const baseline = { totalStake: wallet.totalStake, totalWon: wallet.totalWon };
    const result = await callShanhaijing('buy');
    serverFeatureMode = result.mode;
    await localBuyFeature();
    applyServerRound(result, false, baseline);
    status('免費遊戲已由伺服器啟動，扣款已同步至共用錢包。');
  } catch (error) {
    status(error.message || '購買免費遊戲失敗，請稍後重試。');
  } finally {
    gameRng = null;
    serverFeatureMode = null;
    sharedRoundLock = false;
    ui();
  }
};
