// Server-authoritative implementation of the recovered Cheer Rush v57 rules.
// The client receives the resulting board frames only; it never rolls or pays a spin.
const SYMBOLS = {
  captain: { name: "魅力隊長", weight: 3, character: true, pay: [0, 0, .07, .26, 1] },
  ace: { name: "活力王牌", weight: 4, character: true, pay: [0, 0, .06, .22, .82] },
  sweetheart: { name: "甜心擔當", weight: 5, character: true, pay: [0, 0, .05, .18, .66] },
  dancer: { name: "酷帥舞者", weight: 6, character: true, pay: [0, 0, .042, .15, .52] },
  megaphone: { name: "擴音器", weight: 7, pay: [0, 0, .032, .115, .4] },
  flag: { name: "應援旗", weight: 8, pay: [0, 0, .027, .095, .32] },
  sticks: { name: "加油棒", weight: 9, pay: [0, 0, .023, .08, .27] },
  bow: { name: "蝴蝶結", weight: 11, pay: [0, 0, .018, .06, .2] },
  note: { name: "音符", weight: 12, pay: [0, 0, .015, .05, .16] },
  bolt: { name: "閃電", weight: 13, pay: [0, 0, .012, .04, .13] },
  wild: { name: "五彩星", weight: 2 },
  scatter: { name: "勝利哨", weight: 1.5 }
};
const NORMAL = Object.keys(SYMBOLS).filter(id => id !== "wild" && id !== "scatter");
const BASE_MULTIPLIERS = [1, 2, 3, 5, 10];
const WEIGHTED = Object.entries(SYMBOLS).flatMap(([id, s]) => Array(Math.round(s.weight * 2)).fill(id));
const randomBuffer = new Uint32Array(1);
function int(max) {
  if (!Number.isSafeInteger(max) || max < 1) throw new Error("Invalid random range");
  const limit = Math.floor(0x100000000 / max) * max;
  do { crypto.getRandomValues(randomBuffer); } while (randomBuffer[0] >= limit);
  return randomBuffer[0] % max;
}
const chance = p => int(10000) < Math.round(p * 10000);
const clone = value => JSON.parse(JSON.stringify(value));
const pick = (reel, noScatter = false) => {
  const pool = WEIGHTED.filter(id => (!noScatter || id !== "scatter") && (id !== "wild" || (reel >= 1 && reel <= 3)));
  return pool[int(pool.length)];
};
const board = (noScatter = false) => Array.from({ length: 5 }, (_, x) => Array.from({ length: 4 }, () => pick(x, noScatter)));
const countScatters = g => g.flat().filter(id => id === "scatter").length;
function placeWilds(g, min, max, firstReels = false) {
  const count = min + int(max - min + 1), cells = [];
  for (let x = firstReels ? 0 : 1; x < (firstReels ? 3 : 4); x++) for (let y = 0; y < 4; y++) if (g[x][y] !== "wild") cells.push([x, y]);
  for (let i = cells.length - 1; i > 0; i--) { const j = int(i + 1); [cells[i], cells[j]] = [cells[j], cells[i]]; }
  const chosen = cells.slice(0, count);
  for (const [x, y] of chosen) g[x][y] = "wild";
  return chosen;
}
function winsFor(g) {
  const wins = [];
  for (const id of NORMAL) {
    const cells = []; let ways = 1, reels = 0;
    for (let x = 0; x < 5; x++) {
      const ys = [];
      for (let y = 0; y < 4; y++) if (g[x][y] === id || g[x][y] === "wild") ys.push(y);
      if (!ys.length) break;
      ways *= ys.length; reels++; cells.push(...ys.map(y => [x, y]));
    }
    if (reels >= 3) wins.push({ symbol: id, ways, reels, cells });
  }
  return wins;
}
function removeAndDrop(g, cells) {
  const removed = new Set(cells.map(([x, y]) => `${x}:${y}`));
  for (let x = 0; x < 5; x++) {
    const kept = g[x].filter((_, y) => !removed.has(`${x}:${y}`));
    g[x] = [...Array.from({ length: 4 - kept.length }, () => pick(x)), ...kept];
  }
}
function event(events, steps, type, message, g) {
  events.push(message); steps.push({ type: "event", event: type, message, grid: clone(g) });
}
function weightedAmount(options) {
  const r = int(10000); let total = 0;
  for (const [n, p] of options) { total += p * 10000; if (r < total) return n; }
  return options.at(-1)[0];
}
function normalize(input) {
  const s = input && typeof input === "object" ? input : {};
  const mode = s.mode === "free" && Number(s.freeSpins ?? s.free) > 0 ? "free" : "base";
  return {
    mode,
    freeSpins: Math.max(0, Math.min(20, Number.isInteger(s.freeSpins ?? s.free) ? (s.freeSpins ?? s.free) : 0)),
    freeMultiplier: Math.max(2, Math.min(20, Number.isInteger(s.freeMultiplier ?? s.freeMult) ? (s.freeMultiplier ?? s.freeMult) : 2)),
    energy: Math.max(0, Math.min(11, Number.isInteger(s.energy ?? s.cheer) ? (s.energy ?? s.cheer) : 0)),
    baseBet: Math.max(0, Math.min(100000, Number.isSafeInteger(s.baseBet) ? s.baseBet : 0)),
    freeSessionWin: Math.max(0, Number.isSafeInteger(s.freeSessionWin) ? s.freeSessionWin : 0)
  };
}
function normalizeOutputState(s) {
  return { mode: s.mode, free: s.freeSpins, freeMult: s.freeMultiplier, cheer: s.energy, baseBet: s.baseBet, freeSessionWin: s.freeSessionWin };
}

export function playYingyuanSpin(inputState, bet) {
  if (!Number.isSafeInteger(bet) || bet < 100 || bet > 1000 || bet % 100 !== 0) throw new Error("下注金額無效");
  const s = normalize(inputState), wasFree = s.mode === "free";
  if (wasFree && (!s.baseBet || s.baseBet < 1)) throw new Error("免費遊戲下注狀態無效");
  const effectiveBet = wasFree ? s.baseBet : bet, charged = wasFree ? 0 : bet;
  if (wasFree) s.freeSpins--; else s.baseBet = bet;
  const events = [], steps = [], g0 = board();
  let g = g0;
  const initialGrid = clone(g);
  let multiplier = wasFree ? s.freeMultiplier : 1;
  if (wasFree) {
    if (chance(.2)) { const count = weightedAmount([[2,.5],[3,.3],[4,.15],[5,.05]]); const cells = placeWilds(g, count, count); event(events, steps, "captain", `魅力隊長送上 ${cells.length} 個 Wild！`, g); }
    if (chance(.2)) {
      const placements = [];
      for (let x = 0; x < 3; x++) { const ys = [0,1,2,3].filter(y => !["scatter","wild"].includes(g[x][y])); if (ys.length) placements.push([x, ys[int(ys.length)]]); }
      const used = new Set(placements.map(([x,y]) => `${x}:${y}`));
      const extras = []; for (let x=0;x<5;x++) for(let y=0;y<4;y++) if(!["scatter","wild"].includes(g[x][y])&&!used.has(`${x}:${y}`)) extras.push([x,y]);
      for(let i=extras.length-1;i>0;i--){const j=int(i+1);[extras[i],extras[j]]=[extras[j],extras[i]];}
      placements.push(...extras.slice(0,int(3))); for(const [x,y] of placements)g[x][y]="sweetheart";
      event(events, steps, "sweetheart", "甜心擔當召集隊員，綠色甜心符號加入盤面！", g);
    }
    if (chance(.2)) { const n=weightedAmount([[3,.4],[4,.3],[5,.2],[6,.1]]);s.energy=Math.min(12,s.energy+n);event(events,steps,"dancer",`酷帥舞者補充 ${n} 點應援值！`,g); }
  } else if (chance(.2)) {
    const spots=[];for(let x=0;x<5;x++)for(let y=0;y<4;y++)if(g[x][y]!=="scatter")spots.push([x,y]);
    for(let i=spots.length-1;i>0;i--){const j=int(i+1);[spots[i],spots[j]]=[spots[j],spots[i]];}
    const chosen=spots.slice(0,weightedAmount([[2,.5],[3,.3],[4,.15],[5,.05]]));for(const [x,y] of chosen)g[x][y]="wild";
    event(events,steps,"captain",`魅力隊長送上 ${chosen.length} 個 Wild！`,g);
  }
  steps.unshift({ type: "spin", grid: initialGrid, mode: wasFree ? "free" : "base", multiplier });
  let energyTriggered = false;
  function triggerEnergy() {
    while(s.energy>=12){s.energy-=12;energyTriggered=true;
      if(wasFree){
        s.freeSpins=Math.min(20,s.freeSpins+2);s.freeMultiplier=Math.min(20,s.freeMultiplier+2);
        const spots=[];for(let x=0;x<5;x++)for(let y=0;y<4;y++)if(g[x][y]!=="scatter")spots.push([x,y]);
        for(let i=spots.length-1;i>0;i--){const j=int(i+1);[spots[i],spots[j]]=[spots[j],spots[i]];}
        const cells=spots.slice(0,2+int(3));for(const [x,y] of cells)g[x][y]="wild";
        event(events,steps,"encore",`安可應援：+2 次免費遊戲、${cells.length} 個 Wild、倍率 +2！`,g);
      } else {
        const present=NORMAL.filter(id=>g.flat().includes(id));
        if(present.length){const target=present[int(present.length)];let n=0;for(let x=0;x<5;x++)for(let y=0;y<4;y++)if(g[x][y]===target){g[x][y]="wild";n++;}event(events,steps,"encore",`${SYMBOLS[target].name} 全部變成 Wild！`,g);}
      }
    }
  }
  triggerEnergy();
  if(wasFree&&chance(.2)&&!winsFor(g).length&&countScatters(g)<3){
    const previous=clone(g);
    g=board();
    const message="活力王牌送上免費重轉！";events.push(message);steps.push({type:"event",event:"ace",message,grid:previous});
    steps.push({type:"respin",grid:clone(g)});
  }
  const initialScatters=countScatters(g);let total=0,cascade=0;
  while(cascade<12){
    const wins=winsFor(g);if(!wins.length)break;cascade++;
    const cells=[...new Map(wins.flatMap(w=>w.cells).map(p=>[`${p[0]}:${p[1]}`,p])).values()];
    multiplier=wasFree?s.freeMultiplier:BASE_MULTIPLIERS[Math.min(cascade-1,4)];
    const prize=wins.reduce((sum,w)=>sum+effectiveBet*SYMBOLS[w.symbol].pay[w.reels-1]*w.ways*multiplier,0);total+=prize;
    s.energy=Math.min(12,s.energy+Math.min(cascade,4));
    const before=clone(g);removeAndDrop(g,cells);
    const frame={type:"cascade",grid:before,nextGrid:clone(g),cells,wins:wins.map(({symbol,ways,reels})=>({symbol,ways,reels})),prize,multiplier,cascade};steps.push(frame);
    if(wasFree)s.freeMultiplier=Math.min(20,s.freeMultiplier+1);
    triggerEnergy();
  }
  let scat=Math.max(initialScatters,countScatters(g)),awarded=0;
  if(!wasFree&&scat>=3){awarded=scat>=5?12:scat===4?10:8;s.freeSpins=awarded;s.freeMultiplier=2;s.mode="free";s.freeSessionWin=0;}
  else if(wasFree&&scat>=3){awarded=3;s.freeSpins=Math.min(20,s.freeSpins+3);}
  if(wasFree)s.freeSessionWin+=Math.floor(total);
  let freeGameEnded=wasFree&&s.freeSpins===0;
  if(freeGameEnded){s.mode="base";s.freeMultiplier=2;s.baseBet=0;}
  steps.push({type:"finish",grid:clone(g),scatters:scat,awarded,freeGameEnded,energy:s.energy});
  return { grid:g,steps,events,charged,payout:Math.floor(total),state:normalizeOutputState(s),scatters:scat,awarded,freeGameEnded,modeBefore:wasFree?"free":"base",energyTriggered };
}
