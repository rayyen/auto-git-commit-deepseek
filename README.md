# AI Auto Git Commit

[English](https://github.com/rayyen/auto-git-commit-deepseek/blob/main/README.md.en "English")

用 AI 自動產生 git commit 訊息的 VS Code 擴充套件，git 懶人專用。

原名 auto-git-commit-deepseek。從 1.3.0 起除了 DeepSeek（預設），也支援 Claude、OpenAI、Gemini、Ollama 等多種 AI。

## Features

- **自動產生 commit 訊息**：依據暫存區（staged）的差異產生訊息，可先檢視、修改再 commit
- **Commit 面板**：在左側活動列完成 stage、檢視 diff、產生訊息、commit 與 push
- **多種 AI provider**：可隨時切換，每個 provider 各自保存 API key、model 與 Base URL
- **可使用 Claude 訂閱**：透過本機的 Claude Code CLI，不需要 API key
- **多種語言**：commit 訊息可使用英文、繁體中文、簡體中文、日文、韓文等語言
- **多種訊息風格**：Conventional Commits、Gitmoji、Angular 等，也可以完全自訂 prompt

## 支援的 AI Provider

| Provider | 設定值 | 預設模型 | 需要 API key |
| --- | --- | --- | --- |
| Claude Code（Claude 訂閱） | `claude-code` | CLI 的預設模型 | 否，需先安裝並登入 CLI |
| Anthropic API (Claude) | `anthropic` | claude-opus-5-5 | 是 |
| DeepSeek（預設） | `deepseek` | deepseek-chat | 是 |
| OpenAI | `openai` | gpt-4o-mini | 是 |
| OpenRouter | `openrouter` | openai/gpt-4o-mini | 是 |
| Groq | `groq` | llama-3.3-70b-versatile | 是 |
| Google Gemini | `gemini` | gemini-2.0-flash | 是 |
| Qwen (DashScope) | `qwen` | qwen-plus | 是 |
| Moonshot (Kimi) | `moonshot` | moonshot-v1-8k | 是 |
| Ollama（本機） | `ollama` | qwen2.5-coder | 否，需先啟動 Ollama |
| 自訂 OpenAI 相容 API | `custom` | 自行填寫 | 是 |

> 產生訊息時，程式碼差異會傳送給所選的 provider。若不想讓程式碼離開本機，請使用 Ollama 的本機模型。

## Requirements

* 上表任一 provider 的 API key，或已登入的 Claude Code CLI，或本機的 Ollama
* 新分支要先 push 過一次，自動 push 才會成功：`git push --set-upstream origin new-branch`

## Usage

### 使用 Commit 面板

1. 點選左側活動列的 **AI Auto Git Commit** 圖示
2. 展開 commit 按鈕下方的 AI 設定區，選擇 provider，並依需要填寫 API key、model 與 commit 風格
3. 將要提交的檔案加入 Staged Changes；若沒有暫存任何檔案，預設會自動加入所有變更
4. 訊息框下方會顯示目前的訊息風格（**Style**）與語言（**Language**），點一下可切換
5. 按 ✨ 產生訊息，確認或修改內容
6. 按 **Commit & Push**，或在輸入框按 Ctrl+Enter

按鈕預設會在 commit 後自動 push。關閉 `autoPush` 設定後，按鈕會變成 **Commit**，只 commit 不 push。按鈕旁的下拉選單另有 **Pull, Generate, Commit & Push**（一鍵 pull、產生訊息、commit 並 push，不會先讓你檢視訊息）、**Commit & Push**、**Commit (no push)** 與 **Commit (Amend)**。

### 使用指令

按 Ctrl+Shift+P，輸入 `AI Commit`：

| 指令 | 說明 |
| --- | --- |
| Generate Commit Message | 產生訊息並填入面板，不會 commit |
| Generate & Commit | 產生訊息後直接 commit，並依 `autoPush` 設定 push |
| Select AI Provider | 切換 provider |
| Select Commit Message Style | 切換 commit 訊息風格 |
| Select Commit Message Language | 切換 commit 訊息的語言 |
| Set API Key | 設定目前 provider 的 API key |
| Clear API Key | 清除目前 provider 的 API key |

**結果範例**

![結果範例](image/README/1738128627027.png)

## Commit 訊息風格

以 `deepseekCommit.commitStyle` 設定，或在面板中選擇：

| 設定值 | 範例 |
| --- | --- |
| `conventional`（預設） | `feat(auth): add OAuth2 login support` |
| `conventional-body` | 同上，並加上條列說明的 body |
| `gitmoji` | `✨ Add OAuth2 login support` |
| `conventional-gitmoji` | `✨ feat(auth): add OAuth2 login support` |
| `angular` | 標題、body，以及視需要加上的 footer（例如 `Closes #123`） |
| `simple` | `Add OAuth2 login support` |

prompt 會要求 AI 將標題控制在 50–72 個字元，最多不超過 100 個字元。

## API Key

API key 保存在 VS Code 的 SecretStorage，不會寫入設定檔。需要時會自動詢問；若 key 無效，會請你重新輸入並重試一次。

## Extension Settings

以下設定都以 `deepseekCommit.` 開頭。預設值適用於大多數情況。

### AI 設定

| 設定 | 類型 | 預設值 | 說明 |
| --- | --- | --- | --- |
| provider | string | `deepseek` | 使用的 AI provider，見上方列表 |
| providerModels | object | `{}` | 各 provider 的模型名稱，留空使用預設模型 |
| providerUrls | object | `{}` | OpenAI 相容 API 的 Base URL，留空使用預設網址 |
| claudeCodePath | string | (空) | Claude Code CLI 執行檔路徑，留空則自動偵測 |
| commitStyle | string | `conventional` | commit 訊息風格 |
| customPrompt | string | (空) | 自訂 prompt，設定後會取代 `commitStyle` |
| language | string | `en` | commit 訊息的語言，例如 en、zh-TW、zh-CN、ja、ko，也可填寫其他語言名稱 |
| temperature | number | 0.7 | 創造性（0–2），僅適用於 OpenAI 相容 API |
| maxTokens | number | 500 | 回覆的最大 token 數，僅適用於 OpenAI 相容 API |
| requestTimeout | number | 60 | 等待 AI 回覆的秒數；Claude Code 至少會等 120 秒 |

「OpenAI 相容 API」指 Claude Code 與 Anthropic 以外的所有 provider。

`url` 與 `model` 為舊版設定，已由 `providerUrls` 與 `providerModels` 取代，目前只有 DeepSeek 與 Custom 會沿用。

### Git 與 diff 設定

| 設定 | 類型 | 預設值 | 說明 |
| --- | --- | --- | --- |
| autoPush | boolean | true | commit 之後自動 push |
| autoAdd | boolean | true | 產生訊息時若沒有暫存檔案，自動加入所有變更 |
| excludeFiles | string[] | `[".png", ".jpg", ".gif", ".svg"]` | 要排除的檔案，內容不會傳送給 AI。比對路徑結尾，支援 `*`，例如 `.svg`、`package-lock.json`、`dist/*` |
| excludePatterns | string[] | `["import", "// prettier-ignore"]` | 排除符合 Regex 的 diff 行 |

### Token 長度設定

長度為估算值，並非精確計算。請依所選模型的 context 長度調整 `maxPossibleToken`。

| 設定 | 類型 | 預設值 | 說明 |
| --- | --- | --- | --- |
| forceTruncat | boolean | true | diff 過長時自動截斷；關閉後以下設定不會生效 |
| maxPossibleToken | number | 32768 | diff 的 token 上限 |
| chineseRatio | number | 0.6 | 每個中文字估算的 token 數 |
| englishRatio | number | 0.3 | 每個其他字元估算的 token 數 |
| safetyMargin | number | 0.9 | 實際使用的上限比例，其餘作為緩衝 |

### 常用排除模式

比對的對象是 diff 中的每一行，開頭會有 `+` 或 `-`：

* `^[+-]\s*//`：排除整行註解
* `console\.`：排除 console 語句
* `\bTODO\b`：排除包含 TODO 的程式碼
* `\d{4}-\d{2}-\d{2}`：排除日期格式

寫在 settings.json 時，反斜線要重複一次，例如 `"\\bTODO\\b"`。

### 設定範例

```json
{
  "deepseekCommit.provider": "openai",
  "deepseekCommit.providerModels": { "openai": "gpt-4o-mini" },
  "deepseekCommit.commitStyle": "conventional-body",
  "deepseekCommit.language": "zh-TW",
  "deepseekCommit.autoPush": false
}
```

### 自訂 Prompt 範例

支援 `{{diff}}` 與 `{{language}}` 佔位符：

```json
{
  "deepseekCommit.customPrompt": "請用 {{language}} 根據以下 git diff 產生 Conventional Commits 格式的提交訊息。\n格式：<type>(<scope>): <subject>\nSubject 不超過 72 字元，詳細說明放 body。\n\ndiff:\n{{diff}}"
}
```

## Known Issues

* 新分支若尚未設定 upstream，自動 push 會失敗，請先執行 `git push --set-upstream origin new-branch`
* 工作區有多個 git repository 時，只會使用第一個

## Release Notes

完整內容請見 [CHANGELOG](https://github.com/rayyen/auto-git-commit-deepseek/blob/main/CHANGELOG.md)。

### 1.3.4

* 面板顯示目前的 commit 訊息風格與語言，點一下可切換；語言可選英文、繁體中文、簡體中文、日文、韓文等
* 新增 Pull, Generate, Commit & Push，一鍵完成整個流程
* Commit 按鈕會依 `autoPush` 設定顯示 Commit & Push 或 Commit

### 1.3.3

* 修正 `excludeFiles` 未排除檔案內容的問題，並支援檔名與 `*` 萬用字元

### 1.3.2

* 顯示名稱改為 AI Auto Git Commit，面板與輸出頻道同步更名；extension ID 與既有設定不變

### 1.3.1

* 更新 README 與 Marketplace 簡介，說明所有支援的 AI provider

### 1.3.0

* 支援多種 AI provider：Claude Code（訂閱）、Anthropic、OpenAI、OpenRouter、Groq、Gemini、Qwen、Moonshot、Ollama 與自訂 API
* 新增 Commit 面板，可先檢視、修改訊息再 commit，並可直接調整 AI 設定
* 可選擇六種 commit 訊息風格
* 新增請求逾時設定，產生訊息時會顯示進度並可取消
* 修正 Windows 上自動 `git add` 失敗，以及多行 commit 訊息只保留第一行的問題

### 1.2.0

* 新增 `deepseekCommit.customPrompt` 自訂 AI prompt 設定
* 強化預設 Conventional Commits prompt 規則（Subject 長度、Body 使用時機）

### 1.0.9

* 避免超過 token 長度限制

### 1.0.8

* 支援擴充套件設定

### 1.0.7

* 預設忽略 import、.png、.jpg、.gif 等變更
* 移除部分不合法的符號

### 1.0.6

* 依 `vscode.env.language` 產生不同語言的訊息

### 1.0.1

* 改善 API key 輸入流程

### 1.0.0

* 首次發佈
