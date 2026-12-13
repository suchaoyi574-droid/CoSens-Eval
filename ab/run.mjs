import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { prompt, sha } from './prompt.mjs';

const directory = new URL('../.local/', import.meta.url);
const files = {
  exists: name => existsSync(new URL(name, directory)),
  save(name, text) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    writeFileSync(new URL(name, directory), text, { flag: 'wx', mode: 0o600 });
  }
};
const names = ['fullA', 'fullB', 'briefA', 'briefB'];
const orderFor = round => round % 2 ? [...names] : [...names].reverse();
const filename = round => 'ab-' + String(round).padStart(2, '0') + '.json';
class RunError extends Error {}
function check(ok, message) {
  if (!ok) throw new RunError(message);
}

function options(argv) {
  const str = { type: 'string' };
  let args;
  try {
    args = parseArgs({ args: argv, options: {
      run: { type: 'boolean' }, url: str, model: str, seed: str, rounds: str, start: str
    }}).values;
  } catch {
    throw new RunError('参数无效。用法见 ab/RUN.md。');
  }
  function integer(s, min) {
    const n = Number(s);
    check(/^-?\d+$/.test(s) && Number.isSafeInteger(n) && n >= min, '轮号及轮数须为正整数，seed 须为整数。');
    return n;
  }
  const start = integer(args.start ?? '1', 1), rounds = integer(args.rounds ?? '1', 1);
  check(Number.isSafeInteger(start + rounds), '轮号超出范围。');
  const seed = args.seed === undefined ? null : integer(args.seed, Number.MIN_SAFE_INTEGER);
  const model = args.model?.trim() || null;
  check(!args.run || (model && args.url), '实跑须显式指定 --url 和 --model。');
  let url;
  if (args.url !== undefined) {
    try { url = new URL(args.url); } catch { throw new RunError('接口地址无效。'); }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    check(/^https?:\/\//i.test(args.url) && !url.username && !url.password && !url.hash &&
      (url.protocol === 'https:' || (url.protocol === 'http:' && local)),
      '仅支持无用户信息的 HTTPS 地址或本机回环 HTTP 地址。');
  }
  return { live: !!args.run, url, start, rounds, seed, model };
}

function parseAnswer(raw, key) {
  let answers;
  try { answers = JSON.parse(raw); } catch { /* 严格解析，不提取代码块或修复输出。 */ }
  if (key && (raw.includes(key) || JSON.stringify(answers ?? null).includes(key))) {
    return { answers: null, raw: '[已隐藏含凭据的输出]' };
  }
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
    return { answers: null, raw };
  }
  return { answers };
}

// 仅测试时注入替身。命令行没有自定义代码、答案或凭据参数。
export async function run(argv, {
  request = globalThis.fetch, readKey = () => process.env.AB_API_KEY,
  store = files, report = console.log, buildPrompt = prompt
} = {}) {
  const { live, url, start, rounds, seed, model } = options(argv);
  const prompts = Object.fromEntries(names.map(name => [
    name, buildPrompt(name.endsWith('B'), name.startsWith('brief'))
  ]));
  const hashes = Object.fromEntries(names.map(name => [name, sha(prompts[name])]));
  const config = { model, temperature: 0, seed, endpointOrigin: url?.origin ?? null,
    nodeVersion: process.version, rounds, start };
  if (!live) {
    report(JSON.stringify({ dryRun: true, ...config, requests: 4 * rounds,
      firstOrder: orderFor(start), nextOrder: orderFor(start + 1), sha256: hashes }, null, 2));
    return;
  }
  for (let i = start; i < start + rounds; i++) {
    check(!store.exists(filename(i)), '.local/' + filename(i) + ' 已存在。可用 --start 指定新轮号。');
  }
  const key = readKey()?.trim();
  check(!key || (!model.includes(key) && !url.href.includes(key)), '请勿将凭据写入命令行参数。');
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers.Authorization = 'Bearer ' + key;
  for (let round = start; round < start + rounds; round++) {
    const order = orderFor(round), arms = {};
    const startedAt = new Date().toISOString();
    let responseModel;
    for (const name of order) {
      const label = '第 ' + round + ' 轮 ' + name;
      const body = { model, temperature: 0, messages: [{ role: 'user', content: prompts[name] }] };
      if (seed !== null) body.seed = seed;
      let data;
      try {
        const res = await request(url.href, { method: 'POST', headers, body: JSON.stringify(body),
          redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(180_000) });
        check(res.ok, label + ' 请求失败，HTTP ' + res.status + '。');
        data = await res.json();
      } catch (e) {
        if (e instanceof RunError) throw e;
        throw new RunError(label + ' 网络或接口响应异常。已停止，不自动重试。');
      }
      check(typeof data?.model === 'string' && data.model.trim() &&
        (!key || !data.model.includes(key)), label + ' 缺少可记录的响应模型标识。');
      responseModel ??= data.model;
      check(responseModel === data.model, label + ' 响应模型标识发生变化，本轮作废。');
      const message = data.choices?.[0]?.message;
      check(message && typeof message === 'object', label + ' 缺少返回消息。');
      const raw = message.content ?? message.refusal ?? '';
      check(typeof raw === 'string', label + ' 需要非流式文本响应。');
      arms[name] = { sha256: hashes[name], responseModel, ...parseAnswer(raw, key) };
    }
    const meta = { ...config, round, order, startedAt, finishedAt: new Date().toISOString(), responseModel };
    store.save(filename(round), JSON.stringify({ meta, arms }, null, 2) + '\n');
    report('已写入 .local/' + filename(round));
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  run(process.argv.slice(2)).catch(err => {
    console.error(err instanceof RunError ? err.message : '运行失败，请检查提示文件和 .local 目录权限。');
    process.exitCode = 1;
  });
}
