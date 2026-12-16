// Server-authoritative engine for 應援全開！
// Uses Web Crypto randomness. This module never trusts client-provided results.
const SYMBOLS = [
  { id: "captain", name: "魅力隊長", pay: [20, 75, 270], weight: 2 },
  { id: "ace", name: "活力王牌", pay: [18, 60, 200], weight: 3 },
  { id: "sweet", name: "甜心擔當", pay: [20, 70, 190], weight: 3 },
  { id: "dancer", name: "酷帥舞者", pay: [12, 35, 100], weight: 4 },
  { id: "megaphone", name: "擴音器", pay: [8, 30, 75], weight: 6 },
  { id: "flag", name: "應援旗", pay: [6, 20, 60], weight: 7 },
  { id: "stick", name: "加油棒", pay: [4, 12, 50], weight: 9 },
  { id: "bow", name: "蝴蝶結", pay: [3, 9, 40], weight: 10 },
  { id: "note", name: "音符", pay: [2, 6, 30], weight: 12 },
  { id: "bolt", name: "閃電", pay: [1, 3, 18], weight: 14 },
  { id: "wild", name: "五彩星", wild: true, weight: 5 },
  { id: "scatter", name: "勝利哨", scatter: true, weight: 4 }
];
const ORDINARY = SYMBOLS.filter(s => !s.wild && !s.scatter);
const BY_ID = Object.fromEntries(SYMBOLS.map(s => [s.id, s]));
const weighted = SYMBOLS.flatMap(s => Array(s.weight).fill(s.id));
function randomInt(max) {
  if (!Number.isSafeInteger(max) || max < 1) throw new Error("Invalid random range");
  const ceiling = Math.floor(0x100000000 / max) * max;
  const bytes = new Uint32Array(1);
  let n;
  do { crypto.getRandomValues(bytes); n = bytes[0]; } while (n >= ceiling);
  return n % max;
}
function chance(p) { return randomInt(10000) < Math.round(p * 10000); }
function pick(reel) {
  const pool = weighted.filter(id => id !== "wild" || (reel >= 1 && reel <= 3));
  return pool[randomInt(pool.length)];
}
function makeGrid() { return Array.from({length:5},(_,x)=>Array.from({length:4},()=>pick(x))); }
function countScatters(g) { return g.flat().filter(id=>id==="scatter").length; }
function placeWilds(g,min,max,firstReels=false) {
  const count=min+randomInt(max-min+1), candidates=[];
  for(let x=firstReels?0:1;x<(firstReels?3:4);x++) for(let y=0;y<4;y++) if(g[x][y]!=="wild") candidates.push([x,y]);
  for(let i=candidates.length-1;i>0;i--){const j=randomInt(i+1);[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}
  for(const [x,y] of candidates.slice(0,count))g[x][y]="wild";
  return Math.min(count,candidates.length);
}
function waysWins(g) {
  const wins=[];
  for(const s of ORDINARY){
    let ways=1;const cells=[];
    for(let x=0;x<5;x++){
      const ys=[];for(let y=0;y<4;y++)if(g[x][y]===s.id||g[x][y]==="wild")ys.push(y);
      if(!ys.length)break;
      ways*=ys.length;cells.push(...ys.map(y=>[x,y]));
    }
    const reels=new Set(cells.map(p=>p[0])).size;
    if(reels>=3)wins.push({symbol:s.id,ways,cells,reels});
  }
  return wins;
}
function payout(wins,bet,mult) {
  return wins.reduce((sum,w)=>sum+(bet/1024)*BY_ID[w.symbol].pay[w.reels-3]*w.ways*mult,0);
}
function drop(g,cells) {
  const remove=new Set(cells.map(([x,y])=>x+":"+y));
  for(let x=0;x<5;x++){
    const remain=g[x].filter((_,y)=>!remove.has(x+":"+y));
    const fresh=Array.from({length:4-remain.length},()=>pick(x));
    g[x]=[...fresh,...remain];
  }
}
function applyFreeRoles(g,state,events) {
  if(chance(.2)){const n=placeWilds(g,2,5);events.push("魅力隊長："+n+" 格五彩星");}
  if(chance(.2)){const n=placeWilds(g,0,2,true);events.push("甜心擔當：前 3 軸加入 "+n+" 格五彩星");}
  if(chance(.2)){const n=3+randomInt(4);state.cheer=Math.min(12,state.cheer+n);events.push("酷帥舞者：應援值 +"+n);}
}
function normalizeState(input) {
  const s=input&&typeof input==="object"?input:{};
  return {
    mode:s.mode==="free"?"free":"base",
    free:Number.isInteger(s.free)?Math.max(0,Math.min(20,s.free)):0,
    freeMult:Number.isInteger(s.freeMult)?Math.max(2,Math.min(20,s.freeMult)):2,
    cheer:Number.isInteger(s.cheer)?Math.max(0,Math.min(12,s.cheer)):0,
    baseBet:Number.isSafeInteger(s.baseBet)?Math.max(0,Math.min(100000,s.baseBet)):0
  };
}
export function playYingyuanSpin(inputState, bet) {
  if(!Number.isSafeInteger(bet)||bet<1||bet>100000)throw new Error("下注金額無效");
  const state=normalizeState(inputState);
  if(state.mode==="free"&&state.free<1) {state.mode="base";state.freeMult=2;}
  if(state.mode==="free"&&(!state.baseBet||state.baseBet<1))throw new Error("免費遊戲下注狀態無效");
  const effectiveBet=state.mode==="free"?state.baseBet:bet;
  const charged=state.mode==="base"?bet:0;
  if(state.mode==="base")state.baseBet=bet;
  if(state.mode==="free")state.free--;
  let multiplier=state.mode==="base"?1:state.freeMult;
  const events=[],cascades=[];
  let grid=makeGrid();
  if(state.mode==="base"){
    if(chance(.2)){const n=placeWilds(grid,2,5);events.push("魅力隊長支援："+n+" 格五彩星");}
    if(state.cheer>=12){state.cheer=0;const target=ORDINARY[randomInt(ORDINARY.length)].id;let n=0;for(let x=0;x<5;x++)for(let y=0;y<4;y++)if(grid[x][y]===target){grid[x][y]="wild";n++;}events.push("全場應援："+n+" 格轉為五彩星");}
  } else {
    applyFreeRoles(grid,state,events);
    if(state.cheer>=12){state.cheer=0;state.free=Math.min(20,state.free+2);state.freeMult=Math.min(20,state.freeMult+2);const n=placeWilds(grid,2,4);events.push("安可應援：+2 回合、"+n+" 格五彩星、倍率 +2");}
  }
  let total=0;
  for(let cascade=0;cascade<12;cascade++){
    const wins=waysWins(grid);if(!wins.length)break;
    const unique=new Map();for(const w of wins)for(const p of w.cells)unique.set(p[0]+":"+p[1],p);
    const cells=[...unique.values()],prize=payout(wins,effectiveBet,multiplier);
    total+=prize;cascades.push({wins:wins.map(w=>({symbol:w.symbol,ways:w.ways,reels:w.reels})),cells,prize,multiplier});
    const cheerGain=cells.length;state.cheer=Math.min(12,state.cheer+cheerGain);
    if(state.cheer>=12){
      state.cheer=0;
      if(state.mode==="free"){state.free=Math.min(20,state.free+2);state.freeMult=Math.min(20,state.freeMult+2);const n=placeWilds(grid,2,4);events.push("安可應援：+2 回合、"+n+" 格五彩星、倍率 +2");}
      else {const target=ORDINARY[randomInt(ORDINARY.length)].id;let n=0;for(let x=0;x<5;x++)for(let y=0;y<4;y++)if(grid[x][y]===target){grid[x][y]="wild";n++;}events.push("全場應援："+n+" 格轉為五彩星");}
    }
    drop(grid,cells);
    if(state.mode==="base")multiplier=[1,2,3,5,10][Math.min(cascade+1,4)];
    else state.freeMult=Math.min(20,state.freeMult+1);
  }
  let scatters=countScatters(grid);
  if(state.mode==="free"&&total<=0&&scatters<3&&chance(.2)){
    events.push("活力王牌發動幸運重轉！");
    grid=makeGrid();
    const wins=waysWins(grid);
    if(wins.length){
      const unique=new Map();for(const w of wins)for(const p of w.cells)unique.set(p[0]+":"+p[1],p);
      const cells=[...unique.values()],prize=payout(wins,effectiveBet,state.freeMult);
      total+=prize;cascades.push({wins:wins.map(w=>({symbol:w.symbol,ways:w.ways,reels:w.reels})),cells,prize,multiplier:state.freeMult,lucky:true});
      drop(grid,cells);
    }
  }
  scatters=countScatters(grid);
  if(state.mode==="base"&&scatters>=3){state.free=scatters>=5?12:scatters===4?10:8;state.freeMult=2;state.mode="free";events.push("勝利哨觸發："+state.free+" 次免費遊戲");}
  else if(state.mode==="free"&&scatters>=3){state.free=Math.min(20,state.free+3);events.push("免費遊戲追加 3 回合！");}
  const freeGameEnded=state.mode==="free"&&state.free<=0;
  if(freeGameEnded){state.mode="base";state.freeMult=2;state.baseBet=0;}
  return {
    grid,cascades,events,charged,payout:Math.floor(total),state,
    scatters,freeGameEnded,modeBefore:inputState?.mode==="free"?"free":"base"
  };
}
