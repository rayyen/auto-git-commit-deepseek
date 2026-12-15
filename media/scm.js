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

  const persist = () => vscode.setState({ collapsed, draft: msg.value });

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

  $("ai-provider").addEventListener("click", () => vscode.postMessage({ type: "selectProvider" }));
  $("ai-style").addEventListener("click", () => vscode.postMessage({ type: "selectStyle" }));
  genBtn.addEventListener("click", () => vscode.postMessage({ type: "generate" }));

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

  function applyBusy(what) {
    genBtn.disabled = busy;
    commitBtn.disabled = busy;
    moreBtn.disabled = busy;
    genBtn.classList.toggle("spinning", busy && what === "generate");
    genBtn.title = busy && what === "generate" ? "Generating..." : "Generate Commit Message with DeepSeek";
    $("commit-label").textContent = busy && what === "commit" ? "Committing..." : "Commit";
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
      if (m.ai) {
        $("ai-provider").textContent = `${m.ai.provider} · ${m.ai.model}`;
        $("ai-style").textContent = m.ai.style;
      }
      applyBusy();
      render();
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
