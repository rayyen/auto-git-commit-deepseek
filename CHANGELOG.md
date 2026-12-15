# Change Log

All notable changes to the "auto-git-commit-deepseek" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [Released]

- Initial release

## [1.2.0] - 2026-08-06

### Added
- 新增 `deepseekCommit.customPrompt` 自訂 AI prompt 設定，支援 `{{diff}}` 和 `{{language}}` 佔位符
- 強化預設 prompt：採用 Conventional Commits 格式，Subject 建議 50–60 字元、上限 72 字元、避免超過 100 字元

### Changed
- 更新 README：新增 Commit 訊息規範與自訂 Prompt 使用示例
