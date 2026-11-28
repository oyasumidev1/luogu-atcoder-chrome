(() => {
  if (!/^\/contests\/[a-z0-9_-]+\/submit\/?$/i.test(location.pathname)) return;

  let container;
  let previous = null;
  let queue = Promise.resolve();

  function refresh(replaceRevision = null) {
    queue = queue.catch(() => {}).then(async () => {
      const draft = await chrome.runtime.sendMessage({ type: 'read-handoff' });
      if (!draft?.revision || (replaceRevision && replaceRevision !== draft.revision)) return;

      const response = await chrome.runtime.sendMessage({
        type: 'fill-handoff', revision: draft.revision, previous, replace: Boolean(replaceRevision),
      });
      const state = response?.state ?? 'unavailable';
      if (state === 'outdated') return;
      if (state === 'filled') previous = draft.code;
      if (state === 'selected') previous = null;
      showStatus(draft, state);
    });
    queue.catch(() => {});
  }

  function showStatus(draft, state) {
    if (!container) {
      const host = document.createElement('div');
      const root = host.attachShadow({ mode: 'closed' });
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(`
        :host { display: block; margin: 0 0 12px; color-scheme: light dark; }
        .status { padding: 9px 12px; border: 1px solid GrayText; border-radius: 6px;
          background: Canvas; color: CanvasText; font: 13px/1.45 system-ui, sans-serif; }
        button { font: inherit; margin: 5px 8px 0 0; padding: 3px 8px; border: 1px solid GrayText;
          border-radius: 4px; background: Canvas; color: CanvasText; cursor: pointer; }
        textarea { display: block; width: 100%; min-height: 70px; box-sizing: border-box;
          margin-top: 6px; font: 12px ui-monospace, monospace; }
      `);
      root.adoptedStyleSheets = [sheet];
      container = document.createElement('section');
      container.className = 'status';
      container.setAttribute('aria-label', '洛谷草稿');
      root.append(container);
      const form = document.querySelector('form.form-code-submit');
      if (form) form.before(host);
      else (document.getElementById('main-container') ?? document.body).prepend(host);
    }

    const messages = {
      filled: `已填入洛谷草稿（${draft.task}）。请确认语言，完成页面验证并点击官方提交按钮。`,
      selected: `已选择 ${draft.task}。可以在下方继续写代码并提交。`,
      occupied: `官方编辑器已有内容。确认后可覆盖为 ${draft.task} 的洛谷草稿。`,
      'task-missing': `未找到题目 ${draft.task}。请确认比赛和题目后再提交。`,
      unavailable: `暂时无法填入 ${draft.task} 的洛谷草稿。可重试或手动粘贴。`,
    };
    const status = document.createElement('div');
    status.setAttribute('role', 'status');
    status.textContent = messages[state] ?? messages.unavailable;
    container.replaceChildren(status);

    if (state === 'occupied') addButton(draft.code ? '覆盖为洛谷草稿' : '清空代码并切换题目', () => refresh(draft.revision));
    if (state === 'unavailable') addButton('重试填入', () => refresh());
    if (draft.code && ['occupied', 'task-missing', 'unavailable'].includes(state)) {
      addButton('复制洛谷草稿', async () => {
        try {
          await navigator.clipboard.writeText(draft.code);
          status.textContent = '洛谷草稿已复制。';
        } catch {
          let fallback = container.querySelector('textarea');
          if (!fallback) {
            fallback = document.createElement('textarea');
            fallback.readOnly = true;
            fallback.setAttribute('aria-label', '洛谷草稿');
            fallback.value = draft.code;
            container.append(fallback);
          }
          fallback.focus();
          fallback.select();
          status.textContent = '已选中草稿，请按 Ctrl+C 复制。';
        }
      });
    }
  }

  function addButton(label, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', action);
    container.append(button);
  }

  chrome.runtime.onMessage.addListener(message => {
    if (message?.type === 'handoff-changed') refresh();
  });
  refresh();
})();
