importScripts('routing.js');

const pairKey = tabId => `pair:${tabId}`;
const handoffKey = tabId => `handoff:${tabId}`;

chrome.tabs.onRemoved.addListener(tabId => {
  chrome.storage.session.remove([pairKey(tabId), handoffKey(tabId)]).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!sender.tab || sender.frameId !== 0 || !sender.url) return false;

  if (message?.type === 'open-submit' && luoguProblemId(sender.url)) {
    openSubmit(sender.tab, message).then(respond, () => respond({ ok: false }));
    return true;
  }

  const contest = atcoderContestSubmit(sender.url);
  if (contest && ['read-handoff', 'fill-handoff'].includes(message?.type)) {
    handleHandoff(sender, contest, message).then(respond, () => respond({ state: 'unavailable' }));
    return true;
  }
  return false;
});

function isAtCoderFlow(url, contest) {
  if (!url) return false;
  const page = new URL(url);
  if (page.origin !== atcoderOrigin) return false;
  if (page.pathname === '/login') {
    return atcoderContestSubmit(page.searchParams.get('continue')) === contest;
  }
  return page.pathname.startsWith(`/contests/${contest}/submissions/`) ||
    atcoderContestSubmit(url) === contest;
}

async function openSubmit(source, { target, code }) {
  const validSlug = slug => typeof slug === 'string' && /^[a-z0-9_-]+$/i.test(slug);
  if (!validSlug(target?.contest) || !validSlug(target.task) || typeof code !== 'string' ||
      new TextEncoder().encode(code).byteLength > 512 * 1024) {
    return { ok: false };
  }

  const key = pairKey(source.id);
  const { [key]: pair } = await chrome.storage.session.get(key);
  let right = pair && await chrome.tabs.get(pair.tabId).catch(() => null);
  let currentUrl = right?.pendingUrl || right?.url;
  if (right?.windowId !== source.windowId || !isAtCoderFlow(currentUrl, pair?.contest)) {
    right = null;
    currentUrl = null;
  }

  let created = false;
  if (!right) {
    const options = { windowId: source.windowId, active: true, url: 'about:blank' };
    if (typeof chrome.tabs.createSplit === 'function' && !(source.splitViewId >= 0)) {
      right = await chrome.tabs.create({ ...options, splitWithTabId: source.id }).catch(() => null);
    }
    right ??= await chrome.tabs.create(options);
    created = true;
  }

  try {
    await chrome.storage.session.set({
      [key]: { tabId: right.id, contest: target.contest },
      [handoffKey(right.id)]: { ...target, code, revision: crypto.randomUUID() },
    });
    if (atcoderContestSubmit(currentUrl) === target.contest) {
      // Preserve the current official page, including any verification in progress.
      await chrome.tabs.sendMessage(right.id, { type: 'handoff-changed' }).catch(() => {});
      await chrome.tabs.update(right.id, { active: true });
    } else if (currentUrl && new URL(currentUrl).pathname === '/login' && pair?.contest === target.contest) {
      await chrome.tabs.update(right.id, { active: true });
    } else {
      await chrome.tabs.update(right.id, { url: submitUrl(target), active: true });
    }
  } catch (error) {
    if (created) await chrome.tabs.remove(right.id).catch(() => {});
    throw error;
  }

  const tab = await chrome.tabs.get(right.id);
  return { ok: true, split: tab.splitViewId >= 0 };
}

async function handleHandoff(sender, contest, message) {
  const key = handoffKey(sender.tab.id);
  const { [key]: draft } = await chrome.storage.session.get(key);
  if (draft?.contest !== contest) return null;
  if (message.type === 'read-handoff') return draft;
  if (message.revision !== draft.revision) return { state: 'outdated' };

  const [injection] = await chrome.scripting.executeScript({
    target: { tabId: sender.tab.id, documentIds: [sender.documentId] },
    world: 'MAIN',
    func: fillOfficialEditor,
    args: [draft, typeof message.previous === 'string' ? message.previous : null, message.replace === true],
  });
  return { state: injection?.result ?? 'unavailable' };
}

function fillOfficialEditor({ contest, task, code }, previous, replace) {
  const path = `/contests/${contest}/submit`;
  if (location.origin !== 'https://atcoder.jp' || location.pathname.replace(/\/$/, '') !== path) {
    return 'unavailable';
  }

  const form = document.querySelector('form.form-code-submit');
  if (!form || new URL(form.action).pathname !== path) return 'unavailable';

  const taskField = form.querySelector('select[name="data.TaskScreenName"]');
  if (!taskField) return 'unavailable';
  if (!Array.from(taskField.options).some(option => option.value === task && !option.disabled)) {
    return 'task-missing';
  }

  const plain = form.querySelector('textarea[name="sourceCode"]');
  const aceNode = form.querySelector('#editor');
  const plainVisible = Boolean(plain?.getClientRects().length);
  const ace = aceNode?.env?.editor ??
    (aceNode?.classList.contains('ace_editor') ? window.ace?.edit(aceNode) : null);
  const source = plainVisible ? plain.value : ace?.getValue();
  if (typeof source !== 'string') return 'unavailable';

  const taskChanged = taskField.value !== task;
  if (source && source !== code && source !== previous && (code || taskChanged) && !replace) {
    return 'occupied';
  }
  if (taskChanged) {
    taskField.value = task;
    taskField.dispatchEvent(new Event('change', { bubbles: true }));
    if (taskField.value !== task) return 'task-missing';
  }
  if (!code && !taskChanged && !replace) return 'selected';

  if (!plainVisible && ace.getValue() !== code) ace.setValue(code, 1);
  if (plain && plain.value !== code) {
    plain.value = code;
    plain.dispatchEvent(new Event('input', { bubbles: true }));
    plain.dispatchEvent(new Event('change', { bubbles: true }));
  }

  const actual = plainVisible ? plain.value : ace.getValue();
  return actual === code ? (code ? 'filled' : 'selected') : 'unavailable';
}
