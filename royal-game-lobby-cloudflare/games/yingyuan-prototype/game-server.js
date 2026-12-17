(()=>{
const $=id=>document.getElementById(id);
const symbols={
captain:["魅力隊長","👑"],ace:["活力王牌","⚡"],sweet:["甜心擔當","💗"],dancer:["酷帥舞者","🕶️"],
megaphone:["擴音器","📣"],flag:["應援旗","🚩"],stick:["加油棒","✨"],bow:["蝴蝶結","🎀"],
note:["音符","🎵"],bolt:["閃電","⚡"],wild:["五彩星","🌟"],scatter:["勝利哨","📯"]
};
let bet=100,balance=0,busy=false,paused=false,serverState={mode:"base",free:0,freeMult:2,cheer:0},timer=null;
const money=n=>Math.floor(Number(n)||0).toLocaleString("en-US");
function renderHud(){
if(serverState.mode==="free"&&Number(serverState.baseBet)>0)bet=Number(serverState.baseBet);
$("balance").textContent=money(balance);$("bet").textContent=money(bet);
$("betDown").disabled=busy||serverState.mode==="free";$("betUp").disabled=busy||serverState.mode==="free";
$("mode").textContent=serverState.mode==="free"?"免費遊戲":"一般遊戲";
$("cheer").textContent=(serverState.cheer||0)+" / 12";
$("rounds").textContent=serverState.free||0;
$("multiplier").textContent="×"+(serverState.mode==="free"?serverState.freeMult:1);
}
function draw(grid,highlight=new Set()){
const board=$("board");board.replaceChildren();
(grid||[]).forEach((reel,x)=>{
const col=document.createElement("div");col.className="reel";
reel.forEach((id,y)=>{
const meta=symbols[id]||[id,"❔"],cell=document.createElement("div");
cell.className="symbol"+(id==="wild"?" wild":"")+(id==="scatter"?" scatter":"")+(highlight.has(x+":"+y)?" win":"");
cell.textContent=meta[1];const small=document.createElement("small");small.textContent=meta[0];cell.append(small);col.append(cell);
});board.append(col);
});
}
function setStatus(text){$("status").textContent=text;}
async function spin(){
if(busy||paused)return;
let autoContinue=false;
busy=true;$("spin").disabled=true;setStatus("伺服器正在計算本局…");$("event").textContent="安全連線中";
try{
const response=await fetch("/api/auth/game/yingyuan/spin",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({requestId:crypto.randomUUID(),bet})});
const data=await response.json();
if(!response.ok)throw new Error(data.error||"遊戲服務暫時無法使用。");
balance=data.balance;serverState=data.state;autoContinue=true;renderHud();draw(data.grid);
const total=(data.cascades||[]).reduce((n,c)=>n+(Number(c.prize)||0),0);
$("win").textContent="WIN "+money(data.payout);
$("event").textContent=(data.events||[]).join("／")||"本局結束";
if(data.cascades?.length){
const summary=data.cascades.map(c=>(c.wins||[]).map(w=>(symbols[w.symbol]||[w.symbol])[0]+" ×"+w.ways).join("、")).filter(Boolean);
setStatus(summary.join(" → ")+"；彩金 "+money(data.payout));
}else setStatus(data.payout>0?"本局贏得 "+money(data.payout):"本局未中獎");
if(data.freeGameEnded){$("event").textContent="免費遊戲結算";setStatus("免費遊戲結束，總彩金 "+money(data.payout));}
}catch(error){setStatus(error.message||"連線失敗，請稍後重試。");}
finally{
busy=false;$("spin").disabled=false;
if(autoContinue&&serverState.mode==="free"&&serverState.free>0&&!paused)timer=setTimeout(spin,900);
}
}
$("spin").addEventListener("click",spin);
$("betDown").addEventListener("click",()=>{if(!busy){bet=Math.max(1,bet-10);renderHud();}});
$("betUp").addEventListener("click",()=>{if(!busy){bet=Math.min(100000,bet+10);renderHud();}});
$("reset").textContent="重新整理餘額";
$("reset").addEventListener("click",async()=>{if(busy)return;try{const r=await fetch("/api/auth/game/yingyuan/spin",{credentials:"same-origin",cache:"no-store"});const d=await r.json();if(!r.ok)throw new Error(d.error||"請先登入大廳帳號。");balance=Number(d.balance||0);serverState=d.state||serverState;renderHud();setStatus("已重新讀取帳戶餘額與遊戲進度");}catch(e){setStatus(e.message);}});
$("rules").addEventListener("click",()=> $("rulesDialog").showModal());
$("closeRules").addEventListener("click",()=> $("rulesDialog").close());
$("rulesDialog").addEventListener("click",e=>{if(e.target===$("rulesDialog"))$("rulesDialog").close();});
window.addEventListener("message",event=>{
if(event.origin!==location.origin||!event.data||typeof event.data.type!=="string")return;
if(event.data.type==="ROYAL_GAME_PAUSE"){paused=true;if(timer)clearTimeout(timer);}
else if(event.data.type==="ROYAL_GAME_RESUME"){paused=false;if(serverState.mode==="free"&&serverState.free>0&&!busy)timer=setTimeout(spin,100);}
});
(async()=>{
$("balance").previousElementSibling.textContent="帳戶飛飛幣";
$("reset").textContent="更新帳戶餘額";
try{
const r=await fetch("/api/auth/game/yingyuan/spin",{credentials:"same-origin",cache:"no-store"}),d=await r.json();
if(!r.ok)throw new Error(d.error||"請先登入皇家遊戲大廳，才能使用飛飛幣遊玩。");
balance=Number(d.balance||0);serverState=d.state||serverState;renderHud();setStatus(serverState.mode==="free"?"已恢復免費遊戲進度。":"帳戶已連線，按下 SPIN 開始遊玩。");
if(serverState.mode==="free"&&serverState.free>0)timer=setTimeout(spin,500);
}catch(e){$("balance").textContent="—";setStatus(e.message);}
})();
})();