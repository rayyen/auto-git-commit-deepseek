# Change Log

All notable changes to the "auto-git-commit-deepseek" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [Released]

- Initial release

## [1.3.4] - 2026-12-17

### Added
- 面板的訊息框下方顯示目前的 commit 訊息風格與範例，點一下可切換
- 可在面板或以指令 Select Commit Message Language 選擇 commit 訊息的語言（英文、繁體中文、簡體中文、日文、韓文等 13 種，也可自行輸入）；prompt 改用明確的語言名稱，避免繁簡中文混淆
- Commit 按鈕選單新增 Pull, Generate, Commit & Push：一鍵 pull、產生訊息、commit 並 push；pull 失敗、有衝突、產生失敗或取消時都不會 commit

### Changed
- Commit 按鈕的文字改為反映實際行為：`autoPush` 開啟時顯示 Commit & Push，關閉時顯示 Commit

## [1.3.3] - 2026-12-17

### Fixed
- 修正 `deepseekCommit.excludeFiles` 只排除檔案標題行，導致 .svg 等檔案內容仍會傳送給 AI；現在會排除整個檔案，並支援檔名、`*` 萬用字元與不分大小寫
- 暫存的檔案全部被排除或皆為二進位檔時，顯示明確的原因，不再誤報沒有可 commit 的內容

## [1.3.2] - 2026-12-17

### Changed
- 顯示名稱改為 AI Auto Git Commit，左側面板與輸出頻道同步更名；extension ID 與既有設定不變
- 按鈕提示與設定說明不再只提及 DeepSeek

## [1.3.1] - 2026-12-17

### Changed
- 更新中英文 README：說明所有支援的 AI provider、Commit 面板、commit 風格與目前的設定，並補上 Release Notes
- 更新 Marketplace 簡介，不再只提及 DeepSeek

## [1.3.0] - 2026-12-17

### Added
- 左側活動列新增 Source Control 面板（參考 Cursor 介面）：commit 訊息輸入框與 ✨ 產生按鈕、Commit 按鈕（下拉選單含 Commit & Push / Commit (no push) / Amend），以及 Staged Changes / Changes 清單，可 stage、unstage、開啟檔案與檢視 diff；Ctrl+Enter 直接 commit
- 產生訊息與 commit 分開，可先檢視或修改訊息再送出
- 支援多種 AI provider，各自保存 API key：
  - OpenAI 相容 API：DeepSeek、OpenAI、OpenRouter、Groq、Gemini、Qwen、Moonshot、Ollama（本機）、Custom
  - Anthropic API（官方 `@anthropic-ai/sdk`）
  - Claude Code CLI：使用 Claude 訂閱額度，不需 API key（新增 `deepseekCommit.claudeCodePath` 設定）
- 可選擇 commit 訊息風格（`deepseekCommit.commitStyle`）：Conventional Commits、Conventional + 條列 body、Gitmoji、Conventional + Emoji、Angular、Simple
- 新增設定 `deepseekCommit.provider`、`url`、`model`、`temperature`、`maxTokens`，以及指令 Select AI Provider、Select Commit Message Style、Set API Key
- Commit 面板新增可收合的 AI 設定區，可直接設定 provider 的 model、Base URL、API key、Claude Code CLI 路徑與 commit 風格；model 與 URL 依 provider 分開保存
- 自動偵測 Claude Code CLI 的安裝位置，找不到時可用檔案選擇器指定路徑
- 新增 `deepseekCommit.requestTimeout` 設定（預設 60 秒），產生訊息時可取消
- 產生訊息時顯示進度，並將 provider、model、耗時與結果記錄到 DeepSeek Commit 輸出頻道

### Changed
- `deepseekCommit.model` 預設改為留空，代表使用所選 provider 的預設模型
- Clear API Key 改為清除目前 provider 的 key（DeepSeek 沿用原本的 key，不需重新輸入）
- 移除未使用的 `@xenova/transformers` 相依套件，修正 npm audit 回報的高風險弱點並縮小安裝體積
- 升級 `@vscode/test-cli` 至 0.0.16

### Fixed
- 設定原本宣告位置錯誤，未出現在 VS Code 設定頁；已移至 `contributes.configuration`
- 自動 `git add` 原本誤讀 `autoPush` 設定，改為讀取 `autoAdd`
- AI 回覆原本只保留第一行，造成多行 commit body 遺失；現在保留完整訊息並移除 `<think>` 區塊
- 修正 Windows 上自動 `git add` 因路徑錯誤而失敗（"Failed to execute git"）
- API key 無效（401）時會要求重新輸入並重試一次
- 不再將 staged diff 寫入 extension host log

## [1.2.0] - 2026-08-06

### Added
- 新增 `deepseekCommit.customPrompt` 自訂 AI prompt 設定，支援 `{{diff}}` 和 `{{language}}` 佔位符
- 強化預設 prompt：採用 Conventional Commits 格式，Subject 建議 50–60 字元、上限 72 字元、避免超過 100 字元

### Changed
- 更新 README：新增 Commit 訊息規範與自訂 Prompt 使用示例
