import { playYingyuanSpin } from "../../../../lib/yingyuan-engine.js";

const COOKIE = "__Host-royal_session";
const DEFAULT_STATE = { mode: "base", free: 0, freeMult: 2, cheer: 0 };

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: "遊戲服務尚未完成資料庫設定。" }, 503);
  const token = cookieValue(request, COOKIE);
  if (!token) return json({ error: "請先登入，才能使用飛飛幣遊玩。" }, 401);
  const user = await env.DB.prepare(
    "SELECT u.id, u.fly_coins FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?"
  ).bind(await sha256(decodeCookieToken(token)), Math.floor(Date.now() / 1000)).first();
  if (!user) return json({ error: "登入已逾時，請返回大廳重新登入。" }, 401);
  const saved = await env.DB.prepare(
    "SELECT state_json FROM yingyuan_game_state WHERE user_id = ?"
  ).bind(user.id).first();
  let state = DEFAULT_STATE;
  if (saved?.state_json) {
    try { state = JSON.parse(saved.state_json); }
    catch { return json({ error: "遊戲狀態異常，請聯絡管理員。" }, 500); }
  }
  return json({ balance: Number(user.fly_coins || 0), state });
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "請重新整理頁面後再試。" }, 403);
  if (!env.DB) return json({ error: "遊戲服務尚未完成資料庫設定。" }, 503);
  const token = cookieValue(request, COOKIE);
  if (!token) return json({ error: "請先登入，才能使用飛飛幣遊玩。" }, 401);
  const user = await env.DB.prepare(
    "SELECT u.id, u.fly_coins FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?"
  ).bind(await sha256(decodeCookieToken(token)), Math.floor(Date.now() / 1000)).first();
  if (!user) return json({ error: "登入已逾時，請返回大廳重新登入。" }, 401);

  let body;
  try { body = await request.json(); } catch { return json({ error: "旋轉資料格式錯誤。" }, 400); }
  const requestId = typeof body.requestId === "string" ? body.requestId : "";
  const bet = Number(body.bet);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId) || !Number.isSafeInteger(bet) || bet < 100 || bet > 1000 || bet % 100 !== 0) {
    return json({ error: "下注資料無效。" }, 400);
  }

  // A completed request is always replayed from its stored server result.
  const prior = await env.DB.prepare(
    "SELECT bet, response_json FROM yingyuan_game_rounds WHERE user_id = ? AND request_id = ?"
  ).bind(user.id, requestId).first();
  if (prior) {
    if (Number(prior.bet) !== bet) return json({ error: "本局識別碼已使用於不同下注，請重新旋轉。" }, 409);
    return await responseForRound(env, user.id, requestId, prior.response_json);
  }

  const now = Math.floor(Date.now() / 1000);
  // A per-attempt lease token prevents simultaneous retries with the same
  // round requestId from both treating the existing lock as their own.
  const lockToken = crypto.randomUUID();
  try {
    await env.DB.prepare(
      "INSERT INTO yingyuan_spin_locks (user_id, request_id, expires_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET request_id = excluded.request_id, expires_at = excluded.expires_at WHERE yingyuan_spin_locks.expires_at <= ?"
    ).bind(user.id, lockToken, now + 120, now).run();
  } catch {
    return json({ error: "目前無法鎖定遊戲回合，請稍後重試。" }, 503);
  }
  const lock = await env.DB.prepare("SELECT request_id FROM yingyuan_spin_locks WHERE user_id = ?").bind(user.id).first();
  if (!lock || lock.request_id !== lockToken) {
    return json({ error: "上一局仍在結算中，請稍後重試同一局。" }, 409);
  }

  const current = await env.DB.prepare("SELECT state_json FROM yingyuan_game_state WHERE user_id = ?").bind(user.id).first();
  let state = DEFAULT_STATE;
  if (current?.state_json) {
    try { state = JSON.parse(current.state_json); } catch { await releaseLock(env, user.id, lockToken); return json({ error: "遊戲狀態異常，請聯絡管理員。" }, 500); }
  }

  const roundBet = state.mode === "free" ? Number(state.baseBet || 0) : bet;
  let result;
  try { result = playYingyuanSpin(state, roundBet); }
  catch { await releaseLock(env, user.id, lockToken); return json({ error: "遊戲計算失敗，未執行扣款。" }, 500); }

  const createdAt = Math.floor(Date.now() / 1000);
  const response = {
    grid: result.grid,
    steps: result.steps,
    cascades: result.cascades,
    events: result.events,
    charged: result.charged,
    payout: result.payout,
    state: result.state,
    scatters: result.scatters,
    awarded: result.awarded,
    freeGameEnded: result.freeGameEnded
  };
  const responseJson = JSON.stringify(response);
  const debitId = requestId + ":d";
  const payoutId = requestId + ":p";

  try {
    const statements = [
      env.DB.prepare(
        "INSERT INTO yingyuan_game_rounds (user_id, request_id, bet, charged, payout, response_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, request_id) DO NOTHING"
      ).bind(user.id, requestId, roundBet, result.charged, result.payout, responseJson, createdAt),
      env.DB.prepare(
        "INSERT INTO game_wallet_transactions (user_id, request_id, game, kind, amount, created_at) SELECT ?, ?, 'yingyuan', 'debit', charged, ? FROM yingyuan_game_rounds WHERE user_id = ? AND request_id = ? AND charged > 0 ON CONFLICT(user_id, request_id) DO NOTHING"
      ).bind(user.id, debitId, createdAt, user.id, requestId)
    ];
    if (result.payout > 0) {
      statements.push(env.DB.prepare(
        "INSERT INTO game_wallet_transactions (user_id, request_id, game, kind, amount, created_at) SELECT ?, ?, 'yingyuan', 'payout', payout, ? FROM yingyuan_game_rounds WHERE user_id = ? AND request_id = ? AND payout > 0 ON CONFLICT(user_id, request_id) DO NOTHING"
      ).bind(user.id, payoutId, createdAt, user.id, requestId));
    }
    statements.push(env.DB.prepare(
      "INSERT INTO yingyuan_game_state (user_id, state_json, updated_at) SELECT ?, json_extract(response_json, '$.state'), ? FROM yingyuan_game_rounds WHERE user_id = ? AND request_id = ? ON CONFLICT(user_id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at"
    ).bind(user.id, createdAt, user.id, requestId));
    statements.push(env.DB.prepare("DELETE FROM yingyuan_spin_locks WHERE user_id = ? AND request_id = ?").bind(user.id, lockToken));
    await env.DB.batch(statements);
  } catch (error) {
    const message = String(error?.message || error);
    await env.DB.prepare("DELETE FROM yingyuan_spin_locks WHERE user_id = ? AND request_id = ?").bind(user.id, lockToken).run().catch(() => {});
    if (message.includes("INSUFFICIENT_FLY_COINS")) return json({ error: "飛飛幣不足，請降低下注金額。" }, 409);
    return json({ error: "本局尚未完成入帳，請稍後重試；系統不會重複扣款。" }, 503);
  }

  const saved = await env.DB.prepare(
    "SELECT response_json FROM yingyuan_game_rounds WHERE user_id = ? AND request_id = ?"
  ).bind(user.id, requestId).first();
  return await responseForRound(env, user.id, requestId, saved?.response_json || responseJson);
}

async function responseForRound(env, userId, requestId, responseJson) {
  const debit = await env.DB.prepare(
    "SELECT balance_after FROM game_wallet_transactions WHERE user_id = ? AND request_id = ?"
  ).bind(userId, requestId + ":d").first();
  const payout = await env.DB.prepare(
    "SELECT balance_after FROM game_wallet_transactions WHERE user_id = ? AND request_id = ?"
  ).bind(userId, requestId + ":p").first();
  const wallet = await env.DB.prepare("SELECT fly_coins FROM users WHERE id = ?").bind(userId).first();
  let result;
  try { result = JSON.parse(responseJson); } catch { return json({ error: "本局結果資料異常。" }, 500); }
  return json({
    ...result,
    balance: Number(wallet?.fly_coins || 0),
    balanceAfterDebit: debit ? Number(debit.balance_after) : null,
    balanceAfterPayout: payout ? Number(payout.balance_after) : null
  });
}

async function releaseLock(env, userId, requestId) {
  await env.DB.prepare("DELETE FROM yingyuan_spin_locks WHERE user_id = ? AND request_id = ?").bind(userId, requestId).run().catch(() => {});
}
function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return Boolean(origin && origin === new URL(request.url).origin && request.headers.get("Sec-Fetch-Site") !== "cross-site");
}
function decodeCookieToken(value) {
  try { return decodeURIComponent(value); } catch { return ""; }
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
