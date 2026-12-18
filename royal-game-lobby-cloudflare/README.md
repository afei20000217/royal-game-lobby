# 皇家遊戲大廳（Cloudflare Pages + D1）

這個版本包含公開大廳、帳號／密碼註冊、登入、會員中心、玩家資訊編輯、飛飛幣、商城、每位玩家 100 格的包包、玩家信箱與好友功能（搜尋玩家序號或名稱、好友邀請與好友互寄訊息），以及系統管理後台。玩家可在信箱互寄；全體公告僅能從管理員後台發布。管理後台可搜尋所有玩家並調整帳號、暱稱、地區、民國生日、性別、飛飛幣、大頭照與密碼；密碼不會顯示。重設密碼會讓玩家其他裝置登出。普通玩家序號從 `00000001` 起依序增加；保留 `00000000` 給最高管理員 `afei`。最高管理員可授予或移除一般管理員權限，其他管理員不能變更權限。所有管理 API 都會在伺服器端驗證登入者權限，不能只靠直接輸入網址開啟。商城先上架尼可（5,000 飛飛幣）；每個商品限購一次，成功後會從餘額扣款並放入玩家包包。新玩家建立帳號時獲得 10,000 元飛飛幣，餘額保存在 D1。登入後可從上方會員中心修改帳號或密碼；修改時須再次輸入目前密碼。修改密碼後，其他裝置的登入工作階段會失效。玩家資訊框位於大廳左上角的首頁按鈕下方。玩家可編輯暱稱、台灣地區、民國生日與性別，也可拖曳並縮放裁切大頭照，照片會壓縮後保存至玩家帳號。暱稱由資料庫唯一性限制避免重複。瀏覽器使用每位玩家獨立 salt，以 PBKDF2-HMAC-SHA-256（600,000 次）處理密碼；伺服器僅接收衍生驗證值，經 SHA-256 再雜湊後存入 D1。登入 session 使用隨機、不透明 token，僅以雜湊值存入資料庫，瀏覽器 cookie 設為 HttpOnly、Secure、SameSite=Lax。

## 部署前設定

1. 把本資料夾上傳到既有 GitHub 儲存庫的 `royal-game-lobby-cloudflare/` 子資料夾，保留目前 GitHub Pages 的舊首頁。連接 Cloudflare Pages 時，Production branch 選 `main`，Root directory 設為 `royal-game-lobby-cloudflare`，Build command 設為 `exit 0`，Build output directory 設為 `.`。
2. 在 Cloudflare 建立 D1 資料庫，將 [`migrations/0001_auth.sql`](migrations/0001_auth.sql) 的 SQL 貼到資料庫 Console 執行一次。
3. 既有網站需在同一個 D1 資料庫執行 [`migrations/0002_player_profile.sql`](migrations/0002_player_profile.sql)，新增個人資料欄位並啟用暱稱唯一限制。
4. 既有網站需在同一個 D1 資料庫執行 [`migrations/0003_player_avatar.sql`](migrations/0003_player_avatar.sql)，新增玩家照片欄位。
5. 既有網站需在同一個 D1 資料庫執行 [`migrations/0004_fly_coins.sql`](migrations/0004_fly_coins.sql)，新增飛飛幣餘額欄位；既有玩家也會獲得 10,000 元初始餘額。
6. 在同一個 D1 資料庫執行 [`migrations/0005_player_inventory.sql`](migrations/0005_player_inventory.sql)，建立玩家包包資料表。
7. 在同一個 D1 資料庫執行 [`migrations/0006_player_mail.sql`](migrations/0006_player_mail.sql)，建立玩家信箱與全體公告資料表，並授予 `afei0217` 管理員公告權限。
8. 在同一個 D1 資料庫執行 [`migrations/0007_player_numbers.sql`](migrations/0007_player_numbers.sql)，依建立時間為既有玩家補上序號，並確保新玩家取得下一個序號。
9. 在同一個 D1 資料庫執行 [`migrations/0008_super_admin.sql`](migrations/0008_super_admin.sql)，只授權 `afei` 為最高管理員並保留序號 `00000000`。
10. 在 Pages 專案的 **Settings → Bindings → Add → D1 database binding**，設定變數名稱為 `DB`，選取剛建立的資料庫，然後重新部署。
11. 等部署完成後，開啟 Cloudflare Pages 提供的 `*.pages.dev` 網址。

12. 在同一個 D1 資料庫執行 `migrations/0011_authoritative_game_wallet.sql`，建立與 `users.id`（TEXT）相容的遊戲交易帳本，並啟用餘額不足時拒絕扣款、交易請求不可重複的資料庫保護。單筆交易金額上限為 1,000,000,000,000 飛飛幣，以容納伺服器計算的高額彩金。
13. 首次新增應援全開資料表時才執行 `migrations/0012_yingyuan_game_state.sql`；現有正式資料庫已完成，請勿重跑。
14. 執行 `migrations/0013_yingyuan_spin_lock.sql`，避免同一玩家同時送出多筆旋轉時重複消耗免費回合或覆寫遊戲狀態。
15. 應援全開使用 `/api/auth/game/yingyuan/spin` 伺服器端結算；前端只提交下注額與唯一請求 ID，不得提交盤面或彩金。免費遊戲沿用觸發免費遊戲時的原始下注額。
16. 首次部署好友功能時，在同一個正式 D1 資料庫執行 `migrations/0015_player_friends.sql` 一次，建立好友邀請與關係資料表；請勿重跑已完成的舊 migration。

> 既有正式 D1 已建立 `game_wallet_transactions`、`yingyuan_game_state`、`yingyuan_game_rounds`、`yingyuan_spin_locks`。部署或接手既有資料庫時，先檢查資料表與 Pages 的 `DB` binding；已存在的 migration 不要重複執行。GitHub 內的 migration 檔僅記錄結構，不代表目前 Cloudflare 專案的實際 binding 狀態。

## 《應援全開！》原版

大廳入口 `/games/yingyuan/` 使用找回的 Cheer Rush v57 完整版本，包含原版 5×4、1024 Ways、符號、美術素材、角色動畫、連消、應援值、角色技能、免費遊戲與幸運重轉。原始 prototype 已保留在 `games/yingyuan-prototype/`，不作為正式遊戲入口。

玩法盤面、隨機事件、連消與彩金在 `functions/lib/yingyuan-engine.js` 由 Pages Function 計算；瀏覽器只送出下注額和唯一請求 ID，並播放伺服器回傳的動畫盤面。扣款、彩金與免費遊戲狀態使用既有共用錢包及 D1 表。

Cloudflare Pages Functions 會從 Pages 專案 Root directory（`royal-game-lobby-cloudflare`）內的 `functions/` 目錄自動部署。使用 Git 整合後，推送新提交會觸發新的部署。資料庫 migration 必須在正確的 D1 資料庫執行；僅推送 GitHub 程式碼不會自動建立 D1 資料表。

## 帳號規則

- 帳號：1–24 個字，可使用中文、英文、數字和符號；前後空白會移除、文字會做一致化與轉小寫，不能重複，也不能包含控制字元。
- 密碼：10–128 個字元。處理密碼的高成本運算在玩家瀏覽器進行，Cloudflare Function 只執行快速驗證；舊帳號在首次成功登入時會自動轉換儲存格式。網站不會收集電子郵件，所以玩家忘記密碼時沒有自助重設方式。
- 暱稱：登入後設定，1–24 個字，不能與其他玩家重複；玩家可在資訊欄自行修改。
- 註冊後會自動登入並要求先設定暱稱。
- 只有具管理員權限的帳號才會看到「管理後台」，伺服器也會逐次驗證每個管理 API。只有 `afei` 最高管理員可授予或移除其他帳號的管理員權限；一般管理員無法升權或調整最高管理員。

## 注意

此版本保留 PBKDF2-HMAC-SHA-256 600,000 次迭代，不把密碼明文傳送給伺服器；高成本運算由瀏覽器執行，避免 Cloudflare Workers Free 每次請求 10 ms CPU 時間限制。
