import test from 'node:test';
import assert from 'node:assert/strict';
import { sha } from './prompt.mjs';
import { run } from './run.mjs';

const endpoint = 'https://mock.invalid/v1/chat/completions';
const args = ['--run', '--model', 'mock', '--url', endpoint];
const fakeKey = 'mock-only-test-token';
const noIO = () => assert.fail('测试触发了意外操作');
const fakePrompt = (b, brief) => (brief ? 'brief' : 'full') + (b ? 'B' : 'A');
function fixture() {
  const saved = new Map(), calls = [], logs = [], replies = [];
  const deps = {
    buildPrompt: fakePrompt, report: text => logs.push(text), readKey: () => fakeKey,
    store: { exists: name => saved.has(name), save: (name, value) => saved.set(name, value) },
    async request(url, opts) {
      calls.push({ url, opts, body: JSON.parse(opts.body) });
      const { model = 'mock-01', content = '{}' } = replies.shift() ?? {};
      return { ok: true, json: async () => ({ model, choices: [{ message: { content } }] }) };
    }
  };
  return { deps, saved, calls, logs, replies };
}

test('默认预览不读取凭据、不请求、不写文件', async () => {
  const { deps, logs } = fixture();
  await run([], { ...deps, readKey: noIO, store: { exists: noIO, save: noIO }, request: noIO });
  const plan = JSON.parse(logs[0]);
  assert.equal(plan.dryRun, true);
  assert.equal(plan.requests, 4);
  assert.equal(plan.sha256.briefB, sha('briefB'));
});

test('同轮独立消息、固定参数、跨轮倒序、哈希与文件名', async () => {
  const { deps, saved, calls } = fixture();
  await run([...args, '--rounds', '2', '--seed', '0'], deps);
  const first = ['fullA', 'fullB', 'briefA', 'briefB'], second = [...first].reverse();
  assert.deepEqual(calls.map(x => x.body.messages[0].content), [...first, ...second]);
  for (const { url, opts, body } of calls) {
    assert.equal(url, endpoint);
    assert.equal(opts.method, 'POST');
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.headers.Authorization, 'Bearer ' + fakeKey);
    assert.equal(body.messages.length, 1);
    assert.equal(body.messages[0].role, 'user');
    assert.deepEqual([body.model, body.temperature, body.seed], ['mock', 0, 0]);
  }
  assert.deepEqual([...saved.keys()], ['ab-01.json', 'ab-02.json']);
  for (const [i, value] of [...saved.values()].entries()) {
    assert.equal(value.includes(fakeKey), false);
    const { meta, arms } = JSON.parse(value);
    assert.deepEqual(meta.order, i === 0 ? first : second);
    assert.equal(meta.round, i + 1);
    assert.equal(meta.responseModel, 'mock-01');
    for (const name of first) {
      assert.equal(arms[name].sha256, sha(name));
      assert.deepEqual(arms[name].answers, {});
    }
  }
  await assert.rejects(run(args, deps), /已存在/);
  assert.equal(calls.length, 8);
});

test('严格解析，保留无效原文并防止密钥回显', async () => {
  const { deps, replies, saved, logs } = fixture();
  replies.push({ content: '无效 JSON' }, { content: '[]' }, { content: 'Bearer ' + fakeKey },
    { content: JSON.stringify({ text: fakeKey }) });
  await run(args, deps);
  const text = saved.get('ab-01.json');
  const { arms } = JSON.parse(text);
  for (const a of Object.values(arms)) assert.equal(a.answers, null);
  assert.equal(arms.fullA.raw, '无效 JSON');
  assert.equal(arms.fullB.raw, '[]');
  assert.equal((text + logs.join('')).includes(fakeKey), false);
});

test('响应模型变化或缺失时不保存该轮，不自动重试', async () => {
  for (const model of ['other', null]) {
    const { deps, replies, saved, calls } = fixture();
    replies.push({}, { model });
    await assert.rejects(run(args, deps), /模型标识/);
    assert.equal(saved.size, 0);
    assert.equal(calls.length, 2);
  }
});

test('拒绝隐式目的地、明文远端及 URL 用户信息，支持无密钥回环服务', async () => {
  const { deps, calls, saved } = fixture();
  for (const url of ['http://mock.invalid', 'http://localhost.invalid', 'https://a:b@mock.invalid', 'file:///tmp']) {
    await assert.rejects(run([...args.slice(0, -1), url], deps), /地址/);
  }
  await assert.rejects(run(['--run'], deps), /指定/);
  assert.equal(calls.length, 0);
  await run([...args.slice(0, -1), 'http://127.0.0.1:8000/v1/chat/completions', '--start', '2'],
    { ...deps, readKey: () => undefined });
  assert.equal(saved.has('ab-02.json'), true);
  assert.equal(calls[0].body.messages[0].content, 'briefB');
  assert.equal('seed' in calls[0].body, false);
  assert.equal('Authorization' in calls[0].opts.headers, false);
});
