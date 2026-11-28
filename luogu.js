(() => {
  let panel;

  function syncPage() {
    const problemId = luoguProblemId(location.href);
    if (panel?.problemId === problemId) return;
    panel?.host.remove();
    panel = problemId ? mountPanel(problemId) : null;
  }

  function currentTask(problemId) {
    const context = document.getElementById('lentille-context');
    if (context) {
      try {
        return resolveLuoguTask(problemId, JSON.parse(context.textContent).data?.problem);
      } catch {
        // The problem ID can still resolve common contests while Luogu is loading.
      }
    }
    return resolveLuoguTask(problemId);
  }

  function mountPanel(problemId) {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      :host { all: initial; position: fixed; right: 16px; bottom: 16px; z-index: 2147483646;
        color-scheme: light dark; font: 14px/1.45 system-ui, sans-serif; color: CanvasText; }
      * { box-sizing: border-box; }
      button { font: inherit; cursor: pointer; border: 1px solid GrayText; border-radius: 7px;
        padding: 6px 11px; color: CanvasText; background: Canvas; }
      button:focus-visible, textarea:focus-visible { outline: 2px solid #5985e5; outline-offset: 2px; }
      button:disabled { cursor: wait; opacity: .65; }
      .primary { background: #244b9b; color: #fff; border-color: #244b9b; }
      .dock { width: min(430px, calc(100vw - 32px)); padding: 12px; margin-bottom: 8px;
        border: 1px solid GrayText; border-radius: 10px; background: Canvas;
        box-shadow: 0 4px 16px #0003; }
      header, footer { display: flex; align-items: center; justify-content: space-between;
        gap: 8px; flex-wrap: wrap; }
      h2 { font: 600 14px system-ui, sans-serif; margin: 0; }
      textarea { display: block; width: 100%; height: min(220px, 35vh); min-height: 60px;
        max-height: 55vh; resize: vertical; margin: 10px 0; padding: 8px; border: 1px solid GrayText;
        border-radius: 5px; color: CanvasText; background: Canvas;
        font: 13px/1.5 ui-monospace, Consolas, monospace; tab-size: 4; }
      p { margin: 6px 0 0; font-size: 12px; }
      .toggle { display: block; margin-left: auto; }
    `);
    root.adoptedStyleSheets = [sheet];
    const template = document.createElement('template');
    template.innerHTML = `
      <section class="dock" hidden aria-labelledby="draft-title">
        <header><h2 id="draft-title">AtCoder 草稿</h2><button class="close" type="button">收起</button></header>
        <textarea aria-label="代码草稿" spellcheck="false" autocomplete="off" autocapitalize="off" wrap="off"
          placeholder="在这里写代码，或粘贴已有代码"></textarea>
        <footer><span class="problem"></span><button type="button" class="open primary">打开官方提交页</button></footer>
        <p role="status" aria-live="polite"></p>
      </section>
      <button type="button" class="toggle primary" aria-expanded="false">AtCoder 提交</button>
    `;
    root.append(template.content);

    const dock = root.querySelector('.dock');
    const toggle = root.querySelector('.toggle');
    const editor = root.querySelector('textarea');
    const open = root.querySelector('.open');
    const status = root.querySelector('[role="status"]');
    const storageKey = `draft:${problemId.toLowerCase()}`;
    root.querySelector('.problem').textContent = problemId;
    editor.disabled = true;
    open.disabled = true;

    function setExpanded(expanded) {
      dock.hidden = !expanded;
      toggle.setAttribute('aria-expanded', String(expanded));
      if (expanded) editor.focus();
      else toggle.focus();
    }

    toggle.addEventListener('click', () => setExpanded(dock.hidden));
    root.querySelector('.close').addEventListener('click', () => setExpanded(false));
    dock.addEventListener('keydown', event => {
      if (event.key === 'Escape') setExpanded(false);
      if (event.ctrlKey && event.key === 'Enter') {
        event.preventDefault();
        open.click();
      }
    });

    const encoder = new TextEncoder();
    let saveFailed = false;
    editor.addEventListener('input', () => {
      chrome.storage.local.set({ [storageKey]: editor.value }).then(() => {
        if (saveFailed) status.textContent = '草稿已保存到浏览器。';
        saveFailed = false;
      }, () => {
        status.textContent = '草稿保存失败，可以复制代码或继续打开提交页。';
        saveFailed = true;
      });
    });

    open.addEventListener('click', async () => {
      const target = currentTask(problemId);
      if (!target) {
        status.textContent = '暂时无法识别这道题的 AtCoder 链接。请刷新题面后重试。';
        return;
      }
      const code = editor.value;
      if (encoder.encode(code).byteLength > 512 * 1024) {
        status.textContent = '代码超过 AtCoder 的 512 KiB 上限。';
        return;
      }

      open.disabled = true;
      status.textContent = '正在打开 AtCoder…';
      try {
        const response = await chrome.runtime.sendMessage({ type: 'open-submit', target, code });
        if (!response?.ok) throw new Error('Could not open submission tab');
        status.textContent = response.split
          ? '已打开右侧官方提交页。'
          : '已打开官方标签页。可在 Chrome 标签菜单中手动分屏。';
        if (response.split && !dock.hidden) setExpanded(false);
      } catch {
        status.textContent = '提交页打开失败，请重试。';
      } finally {
        open.disabled = false;
      }
    });

    document.body.append(host);
    chrome.storage.local.get(storageKey).then(result => {
      editor.value = result[storageKey] ?? '';
    }, () => {
      status.textContent = '暂时无法读取本地草稿。';
    }).finally(() => {
      editor.disabled = false;
      open.disabled = false;
      if (!dock.hidden && root.activeElement == null) editor.focus();
    });
    return { problemId, host };
  }

  syncPage();
  window.navigation?.addEventListener('navigatesuccess', syncPage);
})();
