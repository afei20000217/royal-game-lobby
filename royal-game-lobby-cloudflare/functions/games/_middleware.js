const SESSION_COOKIE="__Host-royal_session";
const encoder=new TextEncoder();

export async function onRequest({request,env,next}){
  const requestUrl=new URL(request.url);
  const destination=request.headers.get("Sec-Fetch-Dest")||"";
  const site=request.headers.get("Sec-Fetch-Site")||"";
  const referer=parseReferer(request.headers.get("Referer"));
  const sameOriginReferer=referer?.origin===requestUrl.origin;

  /* Only a signed-in session embedded by the lobby root may load a game page. */
  const fromLobbyFrame=destination==="iframe"&&sameOriginReferer&&referer.pathname==="/"&&(site==="same-origin"||site==="");
  if(fromLobbyFrame){
    if(!await hasSession(request,env))return response("請先登入皇家遊戲大廳，再從大廳進入遊戲。",401);
    return next();
  }

  /* Static assets are served only as same-origin subresources of an active game page. */
  const fromGamePage=destination!=="document"&&sameOriginReferer&&referer.pathname.startsWith("/games/")&&(site==="same-origin"||site==="");
  if(fromGamePage)return next();

  if(destination==="document")return Response.redirect(new URL("/",request.url),302);
  return response("遊戲必須由皇家遊戲大廳開啟。",403);
}

function parseReferer(value){
  if(!value)return null;
  try{return new URL(value);}catch{return null;}
}

async function hasSession(request,env){
  const token=(request.headers.get("Cookie")||"").split(";").map(part=>part.trim()).find(part=>part.startsWith(SESSION_COOKIE+"="))?.slice(SESSION_COOKIE.length+1);
  if(!token||!env.DB)return false;
  let decoded;
  try{decoded=decodeURIComponent(token);}catch{return false;}
  const digest=await crypto.subtle.digest("SHA-256",encoder.encode(decoded));
  const hash=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
  const session=await env.DB.prepare("SELECT 1 AS active FROM sessions WHERE token_hash = ? AND expires_at > ?").bind(hash,Math.floor(Date.now()/1000)).first();
  return Boolean(session);
}

function response(message,status){
  return new Response(message,{status,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
}
