// Retired legacy debit-only endpoint.
// Active games must use their authoritative server-side spin endpoint so
// wager debit, payout, round result, and game state are committed atomically.
export async function onRequestPost() {
  return new Response(JSON.stringify({
    error: "此舊版扣款服務已停用，請透過遊戲專用的伺服器結算服務操作。"
  }), {
    status: 410,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
