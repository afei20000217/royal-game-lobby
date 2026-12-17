(()=>{const $=id=>document.getElementById(id);
const symbols=[
{id:"captain",name:"魅力隊長",icon:"👑",pay:[20,75,270],weight:2},
{id:"ace",name:"活力王牌",icon:"⚡",pay:[18,60,200],weight:3},
{id:"sweet",name:"甜心擔當",icon:"💗",pay:[20,70,190],weight:3},
{id:"dancer",name:"酷帥舞者",icon:"🕶️",pay:[12,35,100],weight:4},
{id:"megaphone",name:"擴音器",icon:"📣",pay:[8,30,75],weight:6},
{id:"flag",name:"應援旗",icon:"🚩",pay:[6,20,60],weight:7},
{id:"stick",name:"加油棒",icon:"✨",pay:[4,12,50],weight:9},
{id:"bow",name:"蝴蝶結",icon:"🎀",pay:[3,9,40],weight:10},
{id:"note",name:"音符",icon:"🎵",pay:[2,6,30],weight:12},
{id:"bolt",name:"閃電",icon:"⚡",pay:[1,3,18],weight:14},
{id:"wild",name:"五彩星",icon:"🌟",wild:true,weight:5},
{id:"scatter",name:"勝利哨",icon:"📯",scatter:true,weight:4}
];
let balance=10000,bet=100,spinning=false,free=0,freeMult=2,cheer=0,mode="base",roundWin=0,autoTimeout=null,pauseRequested=false;
const weighted=symbols.flatMap(s=>Array(s.weight).fill(s));
const rand=arr=>arr[Math.floor(Math.random()*arr.length)];
const pick=reel=>{const pool=weighted.filter(s=>!s.wild||(reel>=1&&reel<=3));return rand(pool);};
const money=n=>Math.floor(n).toLocaleString("en-US");
let grid=[];
function render(){ $("balance").textContent=money(balance);$("bet").textContent=money(bet);$("cheer").textContent=cheer+" / 12";$("rounds").textContent=free;$("mode").textContent=mode==="base"?"一般遊戲":"免費遊戲";$("multiplier").textContent="×"+(mode==="base"?1:freeMult);$("win").textContent="WIN "+money(roundWin); }
function makeGrid(){return Array.from({length:5},(_,x)=>Array.from({length:4},()=>pick(x)));}
function draw(highlight=new Set()){const board=$("board");board.replaceChildren();grid.forEach((reel,x)=>{const col=document.createElement("div");col.className="reel";reel.forEach((s,y)=>{const cell=document.createElement("div");cell.className="symbol"+(s.wild?" wild":"")+(s.scatter?" scatter":"")+(highlight.has(x+","+y)?" win":"");cell.textContent=s.icon;const small=document.createElement("small");small.textContent=s.name;cell.append(small);col.append(cell);});board.append(col);});}
function countScatters(g){return g.flat().filter(s=>s.scatter).length;}
function waysWins(g){const wins=[];for(const s of symbols.filter(s=>!s.wild&&!s.scatter)){let ways=1,used=[];for(let x=0;x<5;x++){const ys=[];for(let y=0;y<4;y++)if(g[x][y].id===s.id||g[x][y].wild)ys.push(y);if(!ys.length)break;ways*=ys.length;used.push(...ys.map(y=>[x,y]));}if(used.length&&used.some(p=>p[0]===2)){const reels=new Set(used.map(p=>p[0])).size;if(reels>=3)wins.push({symbol:s,ways,cells:used,reels});}}return wins;}
function pay(wins,mult){return wins.reduce((sum,w)=>sum+(bet/1024)*w.symbol.pay[w.reels-3]*w.ways*mult,0);}
function applyLeader(g,prob=.2){if(Math.random()>=prob)return 0;return placeWilds(g,2,5);}
function applyCheer(g){const ordinary=symbols.filter(s=>!s.wild&&!s.scatter);const target=rand(ordinary);const wild=symbols.find(z=>z.wild);let n=0;g.forEach(col=>col.forEach((s,y)=>{if(s.id===target.id){col[y]=wild;n++;}}));return n;}
function placeWilds(g,min,max,firstReels=false){const count=min+Math.floor(Math.random()*(max-min+1));const candidates=[];for(let x=firstReels?0:1;x< (firstReels?3:4);x++)for(let y=0;y<4;y++)if(!g[x][y].wild)candidates.push([x,y]);for(let i=candidates.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}const wild=symbols.find(z=>z.wild);for(const [x,y] of candidates.slice(0,count))g[x][y]=wild;return Math.min(count,candidates.length);}
function triggerCheer(){if(cheer<12)return;cheer=0;if(mode==="free"){free=Math.min(20,free+2);freeMult=Math.min(20,freeMult+2);const n=placeWilds(grid,2,4);$("event").textContent="安可應援！+2 回合、+"+n+" 格五彩星、倍率 +2";}else{const n=applyCheer(grid);$("event").textContent="全場應援！"+n+" 格轉為五彩星";}}
function addCheer(n){cheer=Math.min(12,cheer+n);triggerCheer();}
function applyFreeRoles(g){const events=[];if(Math.random()<.2){const n=placeWilds(g,2,5);events.push("魅力隊長："+n+" 格五彩星");}if(Math.random()<.2){const n=placeWilds(g,0,2,true);events.push("甜心擔當：前 3 軸加入 "+n+" 格五彩星");}if(Math.random()<.2){const n=3+Math.floor(Math.random()*4);cheer=Math.min(12,cheer+n);events.push("酷帥舞者：應援值 +"+n);}return events;}

function drop(g,cells){const remove=new Set(cells.map(([x,y])=>x+","+y));for(let x=0;x<5;x++){const remain=g[x].filter((s,y)=>!remove.has(x+","+y));const fresh=Array.from({length:4-remain.length},()=>pick(x));g[x]=[...fresh,...remain];}}
async function pause(ms){return new Promise(r=>setTimeout(r,ms));}
async function spin(){if(spinning||pauseRequested)return;if(mode==="base"&&balance<bet){$("status").textContent="測試點數不足，請降低下注。";return;}spinning=true;$("spin").disabled=true;roundWin=0;let mult=mode==="base"?1:freeMult;if(mode==="base")balance-=bet;else free--;render();$("status").textContent="應援隊伍準備中…";$("event").textContent="SPIN";await pause(200);grid=makeGrid();if(mode==="base"){const n=applyLeader(grid,.2);if(n)$("event").textContent="魅力隊長支援："+n+" 格五彩星";if(cheer>=12)triggerCheer();}else{const roleEvents=applyFreeRoles(grid);if(roleEvents.length)$("event").textContent=roleEvents.join("／");triggerCheer();}draw();await pause(550);let cascade=0,total=0;while(cascade<12){const wins=waysWins(grid);if(!wins.length)break;const cells=[...new Map(wins.flatMap(w=>w.cells).map(p=>[p.join(","),p])).values()];const prize=pay(wins,mult);total+=prize;roundWin+=prize;draw(new Set(cells.map(p=>p.join(","))));$("status").textContent="Ways 中獎！";$("event").textContent=wins.map(w=>w.symbol.name+" ×"+w.ways).join("・");await pause(300);addCheer(cells.length);drop(grid,cells);cascade++;if(mode==="base")mult=[1,2,3,5,10][Math.min(cascade,4)];else freeMult=Math.min(20,freeMult+1);draw();await pause(550);}
balance+=Math.floor(total);let scat=countScatters(grid);if(mode==="free"&&total<=0&&scat<3&&Math.random()<.2){$("event").textContent="活力王牌發動幸運重轉！";await pause(600);grid=makeGrid();draw();await pause(550);const luckyWins=waysWins(grid);if(luckyWins.length){const luckyCells=[...new Map(luckyWins.flatMap(w=>w.cells).map(p=>[p.join(","),p])).values()];const luckyPrize=pay(luckyWins,freeMult);total+=luckyPrize;roundWin+=luckyPrize;draw(new Set(luckyCells.map(p=>p.join(","))));await pause(300);drop(grid,luckyCells);draw();}}scat=countScatters(grid);if(mode==="base"&&scat>=3){free=scat>=5?12:scat===4?10:8;freeMult=2;mode="free";$("event").textContent="勝利哨觸發！獲得 "+free+" 次免費遊戲";}else if(mode==="free"&&scat>=3){free=Math.min(20,free+3);$("event").textContent="免費遊戲追加 3 回合！";}
if(mode==="free"&&free<=0){mode="base";$("status").textContent="免費遊戲結束，總彩金 "+money(total);$("event").textContent="免費遊戲結算";}else{$("status").textContent=total>0?"本局贏得 "+money(total):"本局未中獎";}render();draw();await pause(mode==="free"?400:200);spinning=false;$("spin").disabled=false;if(mode==="free"&&!pauseRequested)setTimeout(spin,400);}
$("spin").addEventListener("click",spin);$("betDown").addEventListener("click",()=>{if(!spinning)bet=Math.max(10,bet-10),render();});$("betUp").addEventListener("click",()=>{if(!spinning)bet=Math.min(1000,bet+10),render();});$("reset").addEventListener("click",()=>{if(spinning)return;balance=10000;bet=100;free=0;freeMult=2;cheer=0;mode="base";roundWin=0;render();$("status").textContent="測試點數已重設";});$("rules").addEventListener("click",()=> $("rulesDialog").showModal());$("closeRules").addEventListener("click",()=> $("rulesDialog").close());$("rulesDialog").addEventListener("click",e=>{if(e.target===$("rulesDialog"))$("rulesDialog").close();});
window.addEventListener("message",event=>{if(event.origin!==location.origin||!event.data||typeof event.data.type!=="string")return;if(event.data.type==="ROYAL_GAME_PAUSE"){pauseRequested=true;}else if(event.data.type==="ROYAL_GAME_RESUME"){pauseRequested=false;if(mode==="free"&&!spinning)spin();}});
$("paytable").innerHTML=symbols.filter(s=>s.pay).map(s=>'<div class="pay-row"><span>'+s.icon+' '+s.name+'</span><b>'+s.pay[0]+'×</b><b>'+s.pay[1]+'×</b><b>'+s.pay[2]+'×</b></div>').join("");grid=makeGrid();draw();render();
})();