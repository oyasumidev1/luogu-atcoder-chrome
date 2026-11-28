const atcoderOrigin = 'https://atcoder.jp';
const luoguOrigins = ['https://www.luogu.com.cn', 'https://luogu.com.cn'];

function luoguProblemId(url) {
  const page = new URL(url);
  if (!luoguOrigins.includes(page.origin)) return null;
  return /^\/problem\/(AT_[a-z0-9_-]+)\/?$/i.exec(page.pathname)?.[1] ?? null;
}

function atcoderTask(url) {
  if (typeof url !== 'string') return null;
  let page;
  try {
    page = new URL(url);
  } catch {
    return null;
  }
  if (page.origin !== atcoderOrigin) return null;
  const match = /^\/contests\/([a-z0-9_-]+)\/tasks\/([a-z0-9_-]+)\/?$/i.exec(page.pathname);
  return match && { contest: match[1], task: match[2] };
}

function atcoderContestSubmit(url) {
  if (!url) return null;
  let page;
  try {
    page = new URL(url);
  } catch {
    return null;
  }
  if (page.origin !== atcoderOrigin) return null;
  return /^\/contests\/([a-z0-9_-]+)\/submit\/?$/i.exec(page.pathname)?.[1] ?? null;
}

function submitUrl({ contest, task }) {
  const page = new URL(`/contests/${contest}/submit`, atcoderOrigin);
  page.searchParams.set('taskScreenName', task);
  return page.href;
}

function resolveLuoguTask(problemId, problem) {
  if (problem?.pid?.toLowerCase() === problemId.toLowerCase()) {
    const canonical = atcoderTask(problem.vjudge?.link);
    if (canonical) return canonical;
  }

  const task = problemId.slice(3).toLowerCase();
  const match = /^((?:abc|arc|agc|ahc)\d+|dp|typical90|practice)_[a-z0-9]+$/.exec(task);
  return match && { contest: match[1], task };
}
