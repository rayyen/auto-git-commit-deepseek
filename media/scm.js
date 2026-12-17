// @ts-check
(function () {
  // @ts-ignore
  const vscode = acquireVsCodeApi();
  const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

  const msg = /** @type {HTMLTextAreaElement} */ ($("msg"));
  const genBtn = /** @type {HTMLButtonElement} */ ($("gen"));
  const commitBtn = /** @type {HTMLButtonElement} */ ($("commit"));
  const moreBtn = /** @type {HTMLButtonElement} */ ($("more"));
  const menu = $("menu");
  const groupsEl = $("groups");

  const saved = vscode.getState() || {};
  /** @type {Record<string, boolean>} */
  const collapsed = saved.collapsed || {};
  let state = null;
  let busy = false;

  const ICON = {
    chevron: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M8 10.7L3.6 6.3l.7-.7L8 9.3l3.7-3.7.7.7z"/></svg>',
    plus: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M14 7.5H8.5V2h-1v5.5H2v1h5.5V14h1V8.5H14z"/></svg>',
    minus: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M14 7.5v1H2v-1z"/></svg>',
    file: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M10.6 1H3.5l-.5.5v13l.5.5h9l.5-.5V3.4L10.6 1zM12 14H4V2h6v2.5l.5.5H12v9zm-1-10V2.4L12.6 4H11z"/></svg>',
    goto: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M9 2v1h3.3L6.6 8.6l.7.7L13 3.7V7h1V2zM12 13H3V4h4V3H2.5l-.5.5v10l.5.5h10l.5-.5V9h-1z"/></svg>',
  };

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let aiOpen = !!saved.aiOpen;
  const persist = () => vscode.setState({ collapsed, draft: msg.value, aiOpen });

  // ---------------- message box
  if (saved.draft) {
    msg.value = saved.draft;
  }
  msg.addEventListener("input", () => {
    persist();
    vscode.postMessage({ type: "messageChanged", message: msg.value });
  });
  msg.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      commit("default");
    }
  });

  // ---------------- AI settings（依 provider 顯示需要的欄位）
  const aiToggle = $("ai-toggle");
  const aiBox = $("ai-settings");
  let settings = null;

  function applyAiOpen() {
    aiToggle.classList.toggle("collapsed", !aiOpen);
    aiBox.classList.toggle("hidden", !aiOpen);
  }
  aiToggle.querySelector(".twistie").innerHTML = ICON.chevron;
  aiToggle.addEventListener("click", () => {
    aiOpen = !aiOpen;
    applyAiOpen();
    persist();
  });
  applyAiOpen();

  const field = (label, control, hint) =>
    `<label class="field"><span class="field-label">${label}</span>${control}${hint ? `<span class="hint">${hint}</span>` : ""}</label>`;

  function renderSettings() {
    if (!settings) {
      return;
    }
    const s = settings;
    const p = s.provider;
    $("ai-summary").textContent = `${s.summary.provider} · ${s.summary.model}`;
    $("style-name").textContent = s.summary.style;
    $("style-example").textContent = s.summary.styleExample;
    $("style-row").title = s.summary.styleHint;
    $("lang-name").textContent = s.summary.language;
    $("lang-row").title = s.summary.languageHint;

    // 使用者正在輸入時不要重繪，以免游標或內容被打斷
    if (aiBox.contains(document.activeElement) && document.activeElement.tagName === "INPUT") {
      return;
    }

    let html = field(
      "AI",
      `<select id="f-provider">${s.providers
        .map((o) => `<option value="${esc(o.id)}"${o.id === p.id ? " selected" : ""}>${esc(o.label)}</option>`)
        .join("")}</select>`
    );

    if (p.kind === "claude-code") {
      html += field(
        "CLI path",
        `<span class="inline"><input id="f-cli" type="text" value="${esc(s.cliPath)}" placeholder="${esc(
          s.cliDetected ? "Auto: " + s.cliDetected : "Not found — choose the claude executable"
        )}"><button class="small" data-act="browseCli">Browse…</button></span>`,
        s.cliPath || s.cliDetected ? "" : "找不到 claude，請安裝 Claude Code 並登入，或指定執行檔"
      );
      html += field(
        "Model",
        `<input id="f-model" type="text" value="${esc(s.model)}" placeholder="CLI default (sonnet, opus, haiku…)">`
      );
    } else {
      if (p.kind === "openai") {
        html += field(
          "Base URL",
          `<input id="f-url" type="text" value="${esc(s.url)}" placeholder="${esc(p.defaultUrl || "Required, e.g. https://host/v1")}">`
        );
      }
      html += field(
        "Model",
        `<input id="f-model" type="text" value="${esc(s.model)}" placeholder="${esc(p.defaultModel || "Required")}">`
      );
    }

    if (p.needsKey) {
      html += field(
        "API key",
        `<span class="inline"><span class="key-status ${s.hasKey ? "ok" : "missing"}">${s.hasKey ? "Saved ✓" : "Not set"}</span>` +
          `<button class="small" data-act="setKey">${s.hasKey ? "Change…" : "Set…"}</button>` +
          (s.hasKey ? `<button class="small secondary" data-act="clearKey">Clear</button>` : "") +
          `</span>`
      );
    } else if (p.kind === "claude-code") {
      html += field("API key", `<span class="hint">不需要，使用 Claude 訂閱登入</span>`);
    }

    html += field(
      "Style",
      `<select id="f-style"${s.customPrompt ? " disabled" : ""}>${s.styles
        .map(
          (o) =>
            `<option value="${esc(o.id)}" title="${esc(o.description)}"${o.id === s.style ? " selected" : ""}>${esc(o.label)}</option>`
        )
        .join("")}</select>`,
      s.customPrompt ? "已設定 customPrompt，風格設定不會套用" : ""
    );
    aiBox.innerHTML = html;
  }

  aiBox.addEventListener("change", (e) => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    if (t.id === "f-provider") {
      vscode.postMessage({ type: "setProvider", id: t.value });
    } else if (t.id === "f-style") {
      vscode.postMessage({ type: "setStyle", id: t.value });
    } else if (t.id === "f-model" || t.id === "f-url" || t.id === "f-cli") {
      const fieldName = t.id === "f-model" ? "model" : t.id === "f-url" ? "url" : "cliPath";
      vscode.postMessage({ type: "setField", field: fieldName, value: t.value });
    }
  });
  aiBox.addEventListener("keydown", (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    if (e.key === "Enter" && t.tagName === "INPUT") {
      t.blur(); // 觸發 change 事件儲存
    }
  });
  aiBox.addEventListener("click", (e) => {
    const btn = /** @type {HTMLElement} */ (e.target).closest("button[data-act]");
    if (btn) {
      e.preventDefault();
      vscode.postMessage({ type: btn.getAttribute("data-act") });
    }
  });
  genBtn.addEventListener("click", () => vscode.postMessage({ type: "generate" }));
  $("lang-row").addEventListener("click", () => vscode.postMessage({ type: "selectLanguage" }));
  $("style-row").addEventListener("click", () => vscode.postMessage({ type: "selectStyle" }));

  // ---------------- commit button & menu
  function commit(mode) {
    if (busy) {
      return;
    }
    vscode.postMessage({ type: "commit", message: msg.value, mode });
  }
  commitBtn.addEventListener("click", () => commit("default"));
  moreBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    menu.classList.toggle("hidden");
  });
  menu.addEventListener("click", (e) => {
    const item = /** @type {HTMLElement} */ (e.target).closest(".menu-item");
    if (item) {
      menu.classList.add("hidden");
      commit(item.getAttribute("data-mode"));
    }
  });
  document.addEventListener("click", () => menu.classList.add("hidden"));

  let busyWhat;
  let autoPush = true;

  // 狀態更新（state）不帶 what，沿用目前的動作，避免進行中的按鈕文字被重設
  function applyBusy(what = busyWhat) {
    genBtn.disabled = busy;
    commitBtn.disabled = busy;
    moreBtn.disabled = busy;
    genBtn.classList.toggle("spinning", busy && what === "generate");
    genBtn.title = busy && what === "generate" ? "Generating..." : "Generate Commit Message with AI";
    busyWhat = busy ? what : undefined;
    updateCommitLabel();
  }

  /** 按鈕文字反映實際行為：autoPush 開啟時，commit 後會自動 push */
  function updateCommitLabel() {
    $("commit-label").textContent =
      busyWhat === "pull" ? "Pulling..."
      : busyWhat === "commit" ? "Committing..."
      : autoPush ? "Commit & Push" : "Commit";
  }

  // ---------------- file groups
  function renderGroup(key, title, files, groupAction) {
    const isCollapsed = !!collapsed[key];
    const actions =
      groupAction === "stageAll"
        ? `<button class="icon-btn" data-act="stageAll" title="Stage All Changes">${ICON.plus}</button>`
        : groupAction === "unstageAll"
          ? `<button class="icon-btn" data-act="unstageAll" title="Unstage All Changes">${ICON.minus}</button>`
          : "";
    const rows = files.length
      ? files
          .map((f) => {
            const rowAction =
              key === "staged"
                ? `<button class="icon-btn" data-act="unstage" title="Unstage Changes">${ICON.minus}</button>`
                : `<button class="icon-btn" data-act="stage" title="Stage Changes">${ICON.plus}</button>`;
            return `<div class="row" data-uri="${esc(f.uri)}" data-group="${key}" title="${esc(
              (f.dir ? f.dir + "/" : "") + f.name
            )} • ${esc(f.text)}">
              <span class="file-ico ${f.kind}">${ICON.file}</span>
              <span class="name ${f.kind}">${esc(f.name)}</span>
              <span class="dir">${esc(f.dir)}</span>
              <span class="actions">
                ${f.kind !== "deleted" ? `<button class="icon-btn" data-act="open" title="Open File">${ICON.goto}</button>` : ""}
                ${rowAction}
              </span>
              <span class="letter ${f.kind}">${esc(f.letter)}</span>
            </div>`;
          })
          .join("")
      : `<div class="empty">No ${title.toLowerCase()}</div>`;

    return `<div class="group-head ${isCollapsed ? "collapsed" : ""}" data-key="${key}">
        <span class="twistie">${ICON.chevron}</span>
        <span class="group-title">${title}</span>
        <span class="actions">${actions}</span>
        <span class="count">${files.length}</span>
      </div>
      <div class="group-body">${rows}</div>`;
  }

  function render() {
    if (!state) {
      return;
    }
    $("no-repo").classList.toggle("hidden", state.hasRepo);
    $("main").classList.toggle("hidden", !state.hasRepo);
    if (!state.hasRepo) {
      return;
    }
    let html = "";
    if (state.merge.length) {
      html += renderGroup("merge", "Merge Changes", state.merge, "");
    }
    html += renderGroup("staged", "Staged Changes", state.staged, "unstageAll");
    html += renderGroup("changes", "Changes", state.changes, "stageAll");
    groupsEl.innerHTML = html;
    msg.placeholder = `Message (Ctrl+Enter to commit on '${state.branch || "HEAD"}')`;
  }

  groupsEl.addEventListener("click", (e) => {
    const target = /** @type {HTMLElement} */ (e.target);
    const btn = target.closest("button[data-act]");
    const row = target.closest(".row");
    if (btn) {
      e.stopPropagation();
      const act = btn.getAttribute("data-act");
      if (act === "stageAll" || act === "unstageAll") {
        vscode.postMessage({ type: act });
      } else if (row) {
        vscode.postMessage({ type: act, uri: row.getAttribute("data-uri"), group: row.getAttribute("data-group") });
      }
      return;
    }
    if (row) {
      vscode.postMessage({ type: "diff", uri: row.getAttribute("data-uri"), group: row.getAttribute("data-group") });
      return;
    }
    const head = target.closest(".group-head");
    if (head) {
      const key = head.getAttribute("data-key");
      collapsed[key] = !collapsed[key];
      head.classList.toggle("collapsed", collapsed[key]);
      persist();
    }
  });

  // ---------------- messages from extension
  window.addEventListener("message", (e) => {
    const m = e.data;
    if (m.type === "state") {
      const first = state === null;
      state = m.state;
      // 首次載入時，若 webview 沒有草稿就沿用 SCM 輸入框內容
      if (first && !msg.value && state.inputBox) {
        msg.value = state.inputBox;
      }
      busy = m.busy;
      applyBusy();
      render();
    } else if (m.type === "settings") {
      autoPush = m.settings.autoPush;
      updateCommitLabel();
      settings = m.settings;
      renderSettings();
    } else if (m.type === "busy") {
      busy = m.busy;
      applyBusy(m.what);
    } else if (m.type === "message") {
      msg.value = m.message;
      persist();
      if (m.message) {
        msg.focus();
      }
    }
  });

  vscode.postMessage({ type: "ready" });
})();
