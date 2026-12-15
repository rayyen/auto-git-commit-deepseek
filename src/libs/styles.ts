/** 常見的 commit message 規範風格 */
export interface CommitStyle {
  id: string;
  label: string;
  description: string;
  example: string;
  rules: string;
}

const COMMON = `
- Focus on what changed and why; ignore pure formatting changes
- Subject line: imperative mood, no trailing period, ideally 50-72 characters, never over 100
- Only output the commit message itself, no explanation, no markdown code fence`;

export const COMMIT_STYLES: CommitStyle[] = [
  {
    id: "conventional",
    label: "Conventional Commits",
    description: "<type>(<scope>): <subject>，單行標題",
    example: "feat(auth): add OAuth2 login support",
    rules: `Use Conventional Commits (https://www.conventionalcommits.org):
- Format: <type>(<scope>): <subject>
- type: feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert
- scope is optional, a short noun of the affected module
- Mark breaking changes with "!" after the type/scope
- Output a single subject line only${COMMON}`,
  },
  {
    id: "conventional-body",
    label: "Conventional Commits + Body",
    description: "標題 + 空行 + 條列說明",
    example: "refactor(db): remove obsolete script\n\n- Delete outdated manual SQL queries",
    rules: `Use Conventional Commits (https://www.conventionalcommits.org):
- Format: <type>(<scope>): <subject>
- type: feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert
- Then a blank line, then a body of 1-5 bullet points ("- ") explaining what and why
- Wrap body lines at 72 characters
- If there is a breaking change, add a footer "BREAKING CHANGE: <description>"${COMMON}`,
  },
  {
    id: "gitmoji",
    label: "Gitmoji",
    description: "<emoji> <subject>，以 emoji 表示類型",
    example: "✨ Add OAuth2 login support",
    rules: `Use the Gitmoji convention (https://gitmoji.dev):
- Format: <emoji> <subject>
- Pick one emoji: ✨ new feature, 🐛 bug fix, 📝 docs, 💄 UI/style, ♻️ refactor, ⚡️ performance,
  ✅ tests, 🔧 config, 🔨 dev scripts, ⬆️ upgrade deps, 🔥 remove code/files, 🚑️ hotfix,
  🎨 structure/format, 🔒️ security, 🚀 deploy, 🏗️ architecture, 🌐 i18n
- Use the unicode emoji character, not :shortcode:
- Output a single subject line only${COMMON}`,
  },
  {
    id: "conventional-gitmoji",
    label: "Conventional + Emoji",
    description: "<emoji> <type>(<scope>): <subject>",
    example: "✨ feat(auth): add OAuth2 login support",
    rules: `Combine Gitmoji with Conventional Commits:
- Format: <emoji> <type>(<scope>): <subject>
- feat=✨ fix=🐛 docs=📝 style=💄 refactor=♻️ perf=⚡️ test=✅ build=📦 ci=👷 chore=🔧 revert=⏪
- scope is optional
- Output a single subject line only${COMMON}`,
  },
  {
    id: "angular",
    label: "Angular",
    description: "type(scope): subject + body + footer（含 issue 參照）",
    example: "fix(router): handle trailing slash\n\nNormalize URLs before matching.\n\nCloses #123",
    rules: `Use the Angular commit message guidelines:
- Header: <type>(<scope>): <short summary> ; type: build|ci|docs|feat|fix|perf|refactor|test
- Summary in present tense, lowercase first letter, no period
- Blank line, then a body explaining the motivation of the change (prose, wrapped at 72 chars)
- Optional footer: "BREAKING CHANGE: ..." or "Closes #<issue>" only if evident from the diff${COMMON}`,
  },
  {
    id: "simple",
    label: "Simple",
    description: "一句簡潔的祈使句，無前綴",
    example: "Add OAuth2 login support",
    rules: `Write a plain, concise one-line commit message:
- No type prefix, no emoji, no scope
- Start with a capitalized imperative verb (Add, Fix, Update, Remove, Refactor...)
- Output a single line only${COMMON}`,
  },
];

export function getCommitStyle(id: string): CommitStyle {
  return COMMIT_STYLES.find((s) => s.id === id) ?? COMMIT_STYLES[0];
}
