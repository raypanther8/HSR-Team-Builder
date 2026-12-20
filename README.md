# HSR Team Builder（星鐵編隊器）

《崩壞：星穹鐵道》角色持有管理與編隊工具。純前端靜態網頁（原生 HTML / CSS / JavaScript ES Modules），無需後端或建置流程。所有使用者資料存在瀏覽器 `localStorage`。

## 部署到 GitHub Pages

1. 將本資料夾內容推送到 GitHub Repository（`index.html` 在根目錄）。
2. Repository → **Settings → Pages**，Source 選 `Deploy from a branch`，Branch 選 `main`、資料夾 `/ (root)`。
3. 數分鐘後即可由 `https://<帳號>.github.io/<repo>/` 開啟。根目錄或子路徑皆可，程式以 `import.meta.url` 解析 `data/`、`icons/` 路徑。

### 本機預覽

ES Modules 與 `fetch` 不能用 `file://` 開啟，請用任何靜態伺服器：

```bash
python3 -m http.server 8000   # 然後開啟 http://localhost:8000
```

## 維護者更新流程（不需碰前端程式碼）

```text
data/characters.json          角色清單
data/elements_and_paths.json  屬性與命途清單（含圖示）
icons/characters/             角色 icon（正方形）
icons/elements/               屬性圖示
icons/paths/                  命途圖示
```

**新增角色**

1. 把角色正方形 icon 放入 `icons/characters/`。
2. 在 `data/characters.json` 末端追加一筆，`id` 依序遞增（**不可重用或改動既有 id**，使用者資料以 id 記錄）：

   ```json
   { "id": 14, "name": "角色名", "icon": "characters/檔名.png", "path": "命途名", "element": "屬性名" }
   ```
3. `icon` 是相對於 `icons/` 的路徑（與屬性、命途圖示的寫法一致）。`path`、`element` 必須與 `elements_and_paths.json` 的 `name` 完全一致。
4. Commit 並 push。使用者重新整理即取得最新資料（程式以 `no-cache` 抓取）。

**新增屬性／命途**：在 `data/elements_and_paths.json` 對應陣列加一筆（`name`、`key`、`icon`，屬性另有備援色 `color`），圖檔放入 `icons/elements/` 或 `icons/paths/`。陣列順序即篩選選單順序。

**移除角色**：從 `characters.json` 刪掉即可。使用者的持有與隊伍紀錄**不會被清除**：隊伍槽位與組合預覽顯示 `N/A`，找回同 id 角色後會自動恢復。

**圖檔缺失時**：角色顯示名稱文字、屬性退回色塊加單字、命途角標（icon 左下角）留白、命途選單只顯示文字，不會中斷渲染。

## 功能與規則摘要

- **版面**：上方橫幅與隊伍區；**檢視模式不顯示角色列表**，進入編輯隊伍模式才在左側顯示角色列表；手機直式（觸控、寬度 < 768px）顯示轉橫式遮罩。
- **篩選**：`文字 AND (命途聯集) AND (屬性聯集) AND (持有狀況聯集)`，空白條件不限制（持有狀況選項為「持有／未持有」，兩者都勾等同不限制）；選單選項前顯示命途／屬性 icon，收合時標題也會顯示已選項目的 icon；角色列表與「管理持有狀況」頁各有獨立的搜尋／篩選條件；兩處排序皆為：持有者在前 → 依 `elements_and_paths.json` 的屬性順序 → 同屬性依 `characters.json` 順序倒序（管理持有狀況頁調整星魂時不即時重排，重新開啟或變更篩選時才依新狀態排序）。角色 icon 左上為屬性圖標、左下為命途圖標，無圖檔則留白。
- **編輯隊伍模式**：點頂端切換鈕進入／退出；開啟任何覆蓋頁亦視為退出。先點選右側隊伍，再點角色列表中的角色；**點擊隊伍中的角色 icon 可直接將其移除**。
  - 不在隊 → 加入空位（滿 4 人提示）；已在隊 → 移除。
  - 不重複組合下，若角色在他隊 → 自動從原隊伍移出並加入目前隊伍。
- **拖曳（僅電腦／精準指標；手機橫式停用）**

  | 操作 | 不重複組合 | 可重複組合 |
  |---|---|---|
  | 角色池 → 空位 | 加入（先從他隊退出） | 加入 |
  | 角色池 → 有人槽位 | 與他隊原位置對調；角色不在任何隊則取代 | 取代 |
  | 槽位 → 同隊槽位 | 對調／移動 | 對調／移動 |
  | 槽位 → 他隊槽位 | 對調／移動 | 取代（來源清空）；目標隊已有該角色則拒絕 |
  | 槽位 → 拖回角色池 | 移除 | 移除 |

  角色池拖到同隊其他槽位時，單隊不得重複，因此一律為移動／對調。
- **隊伍組合**：一次只啟用一個；「重複規則」建立後不可修改。
- **帳號**：以 **UID 為唯一鍵**；一次只啟用一個，切換時同步切換持有狀況與隊伍組合。首次開啟自動建立預設帳號（UID `000000000`），可在「管理帳號」編輯。
- **匯出**：勾選 UID，每個 UID 各下載一份 `hsr-tb_<UID>.json`（多檔下載若被瀏覽器詢問，請選擇允許）。
- **匯入**：UID 不存在則新增，已存在則以新資料覆蓋；匯入後**不**自動切換啟用帳號。支援一次選多個檔案。

## 程式結構

```text
js/
├── app.js       進入點：狀態轉換、事件分派、點擊／拖曳、帳號匯出入
├── views.js     渲染層：主畫面與四個覆蓋頁
├── teams.js     編隊規則（純函式，已用 Node 驗證）
├── filters.js   篩選邏輯
├── data.js      載入 characters.json 與 elements_and_paths.json；N/A 佔位
├── storage.js   localStorage、資料驗證、匯出入
├── state.js     全域狀態（db 持久化／ui 暫存）
└── dom.js       DOM 小工具、Toast、通用對話框
```

## localStorage 結構

單一 key：`hsr-tb:v1`（讀取失敗時原內容會備份到 `hsr-tb:v1:backup`）。

```jsonc
{
  "schemaVersion": 1,
  "activeUid": "800123456",
  "accounts": {
    "800123456": {
      "uid": "800123456", "name": "Player name", "server": "TW, HK, MO",
      "roster": { "7": 6, "10": 0 },        // 無此 id＝未持有；0～6＝星魂
      "activeTeamSetId": "ts_xxx",
      "teamSets": [{
        "id": "ts_xxx", "name": "主力隊伍", "allowDuplicate": false,
        "teams": [{ "id": "t_xxx", "name": "隊伍 1", "note": "", "slots": [7, 10, null, 3] }]
      }]
    }
  }
}
```

匯出檔格式：`{ "app": "hsr-team-builder", "version": 1, "exportedAt": "...", "account": { ...單一帳號 } }`。匯入同時接受 `{ account }`、`{ accounts: [] }` 與裸帳號物件，並對內容做驗證（角色 id、星魂範圍、單隊／跨隊重複）。
