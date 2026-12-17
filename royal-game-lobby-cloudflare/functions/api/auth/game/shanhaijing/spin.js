import { DEFAULT_STATE, random32, simulateSpin, startFeature } from "../../../../lib/shanhaijing-engine.js";

const COOKIE = "__Host-royal_session";
const GAME = "shanhaijing";

export async function onRequestGet({ request, env }) {
  const user = await authenticatedUser(request, env);
  if (user instanceof Response) return user;
  let state = DEFAULT_STATE;
  const saved = await env.DB.prepare("SELECT state_json FROM shanhaijing_game_state WHERE user_id = ?").bind(user.id).first();
  if (saved?.state_json) {
    try { state = { ...DEFAULT_STATE, ...JSON.parse(saved.state_json) }; }
    catch { return json({ error: "遊戲狀態異常，請聯絡管理員。" }, 500); }
  }
  return json({ balance: Number(user.fly_coins || 0), state });
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "請重新整理頁面後再試。" }, 403);
  const user = await authenticatedUser(request, env);
  if (user instanceof Response) return user;
  let body;
  try { body = await request.json(); } catch { return json({ error: "遊戲資料格式錯誤。" }, 400); }
  const requestId = typeof body.requestId === "string" ? body.requestId : "";
  const action = body.action;
  const bet = Number(body.bet);
  const ante = Boolean(body.ante);
  if (!/^[0-9a-f-]{36}$/i.test(requestId) || !["spin", "buy"].includes(action) ||
      !Number.isSafeInteger(bet) || bet < 100 || bet > 500 || bet % 10 !== 0) {
    return json({ error: "下注資料無效。" }, 400);
  }

  const prior = await env.DB.prepare(
    "SELECT action, response_json FROM shanhaijing_game_rounds WHERE user_id = ? AND request_id = ?"
  ).bind(user.id, requestId).first();
  if (prior) {
    if (prior.action !== action) return json({ error: "操作識別碼已用於其他操作。" }, 409);
    return responseForRound(env, user.id, requestId, prior.response_json);
  }

  const now = Math.floor(Date.now() / 1000);
  try {
    await env.DB.prepare(
      "INSERT INTO shanhaijing_spin_locks (user_id, request_id, expires_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET request_id = excluded.request_id, expires_at = excluded.expires_at WHERE shanhaijing_spin_locks.expires_at <= ?"
    ).bind(user.id, requestId, now + 30, now).run();
  } catch {
    return json({ error: "目前無法鎖定遊戲回合，請稍後重試。" }, 503);
  }
  const lock = await env.DB.prepare("SELECT request_id FROM shanhaijing_spin_locks WHERE user_id = ?").bind(user.id).first();
  if (!lock || lock.request_id !== requestId) return json({ error: "上一局仍在結算中，請稍後再試。" }, 409);

  const saved = await env.DB.prepare("SELECT state_json FROM shanhaijing_game_state WHERE user_id = ?").bind(user.id).first();
  let previous = DEFAULT_STATE;
  try { if (saved?.state_json) previous = { ...DEFAULT_STATE, ...JSON.parse(saved.state_json) }; }
  catch { await releaseLock(env, user.id, requestId); return json({ error: "遊戲狀態異常，請聯絡管理員。" }, 500); }

  const seed = random32();
  let result, roundBet, charged, payout, nextState;
  try {
    if (action === "buy") {
      if (previous.mode !== "base") throw new Error("FEATURE_ACTIVE");
      const purchase = startFeature(previous, bet, seed);
      result = { ...purchase, action: "buy", payout: 0, board: [], feature: purchase.mode };
      roundBet = bet;
      charged = purchase.charged;
      payout = 0;
      nextState = purchase.state;
    } else {
      if (previous.mode === "base") previous = { ...previous, ante };
      roundBet = previous.mode === "base" ? bet : Number(previous.bet || bet);
      result = { ...simulateSpin(previous, roundBet, seed), action: "spin" };
      charged = result.charged;
      payout = result.payout;
      nextState = result.state;
    }
  } catch (error) {
    await releaseLock(env, user.id, requestId);
    if (String(error?.message) === "FEATURE_ACTIVE") return json({ error: "目前已在免費遊戲中。" }, 409);
    return json({ error: "遊戲計算失敗，未執行扣款。" }, 500);
  }

  const createdAt = Math.floor(Date.now() / 1000);
  const responseJson = JSON.stringify(result);
  const statements = [
    env.DB.prepare(
      "INSERT INTO shanhaijing_game_rounds (user_id, request_id, action, bet, charged, payout, response_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, request_id) DO NOTHING"
    ).bind(user.id, requestId, action, roundBet, charged, payout, responseJson, createdAt)
  ];
  if (charged > 0) statements.push(env.DB.prepare(
    "INSERT INTO game_wallet_transactions (user_id, request_id, game, kind, amount, created_at) SELECT ?, ?, 'shanhaijing', 'debit', charged, ? FROM shanhaijing_game_rounds WHERE user_id = ? AND request_id = ? AND charged > 0 ON CONFLICT(user_id, request_id) DO NOTHING"
  ).bind(user.id, requestId + ":d", createdAt, user.id, requestId));
  if (payout > 0) statements.push(env.DB.prepare(
    "INSERT INTO game_wallet_transactions (user_id, request_id, game, kind, amount, created_at) SELECT ?, ?, 'shanhaijing', 'payout', payout, ? FROM shanhaijing_game_rounds WHERE user_id = ? AND request_id = ? AND payout > 0 ON CONFLICT(user_id, request_id) DO NOTHING"
  ).bind(user.id, requestId + ":p", createdAt, user.id, requestId));
  statements.push(env.DB.prepare(
    "INSERT INTO shanhaijing_game_state (user_id, state_json, updated_at) SELECT ?, json_extract(response_json, '$.state'), ? FROM shanhaijing_game_rounds WHERE user_id = ? AND request_id = ? ON CONFLICT(user_id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at"
  ).bind(user.id, createdAt, user.id, requestId));
  statements.push(env.DB.prepare("DELETE FROM shanhaijing_spin_locks WHERE user_id = ? AND request_id = ?").bind(user.id, requestId));

  try { await env.DB.batch(statements); }
  catch (error) {
    await releaseLock(env, user.id, requestId);
    const message = String(error?.message || error);
    if (message.includes("INSUFFICIENT_FLY_COINS")) return json({ error: "飛飛幣不足，請降低下注金額。" }, 409);
    return json({ error: "本局尚未完成入帳，請稍後重試；系統不會重複扣款。" }, 503);
  }
  const stored = await env.DB.prepare(
    "SELECT response_json FROM shanhaijing_game_rounds WHERE user_id = ? AND request_id = ?"
  ).bind(user.id, requestId).first();
  return responseForRound(env, user.id, requestId, stored?.response_json || responseJson);
}

async function authenticatedUser(request, env) {
  if (!env.DB) return json({ error: "遊戲服務尚未完成資料庫設定。" }, 503);
  const token = cookieValue(request, COOKIE);
  if (!token) return json({ error: "請先登入，才能使用飛飛幣遊玩。" }, 401);
  const user = await env.DB.prepare(
    "SELECT u.id, u.fly_coins FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?"
  ).bind(await sha256(decodeURIComponent(token)), Math.floor(Date.now() / 1000)).first();
  return user || json({ error: "登入已逾時，請返回大廳重新登入。" }, 401);
}

async function responseForRound(env, userId, requestId, responseJson) {
  let result;
  try { result = JSON.parse(responseJson); } catch { return json({ error: "本局結果資料異常。" }, 500); }
  const wallet = await env.DB.prepare("SELECT fly_coins FROM users WHERE id = ?").bind(userId).first();
  return json({ ...result, balance: Number(wallet?.fly_coins || 0) });
}
async function releaseLock(env, userId, requestId) {
  await env.DB.prepare("DELETE FROM shanhaijing_spin_locks WHERE user_id = ? AND request_id = ?").bind(userId, requestId).run().catch(() => {});
}
function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return Boolean(origin && origin === new URL(request.url).origin && request.headers.get("Sec-Fetch-Site") !== "cross-site");
}
function cookieValue(request, name) {
  for (const part of (request.headers.get("Cookie") || "").split(";")) {
    const index = part.indexOf("=");
    if (index >= 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
  });
}
