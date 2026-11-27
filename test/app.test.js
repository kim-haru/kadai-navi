'use strict';
// 公開用のコードではなく、ローカルで動作確認するためのテスト。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PrismaClient } = require('@prisma/client');
const base = 'http://127.0.0.1:8000';

function client() {
  let cookie = '';
  return {
    getCookie: () => cookie,
    async request(path, form) {
      const headers = { Cookie: cookie };
      if (form) headers['Content-Type'] = 'application/x-www-form-urlencoded';
      const response = await fetch(base + path, {
        method: form ? 'POST' : 'GET', headers,
        body: form ? new URLSearchParams(form) : undefined, redirect: 'manual'
      });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      return { status: response.status, headers: response.headers, html: await response.text() };
    }
  };
}

test('フォーム・保存・絞り込み・利用者の分離', async t => {
  const a = client();
  const b = client();
  const prisma = new PrismaClient();
  t.after(async () => {
    // このテストで作った利用者のデータだけを片付ける。
    for (const user of [a, b]) {
      const id = user.getCookie().split('=')[1];
      if (id) await prisma.visitor.deleteMany({ where: { id } });
    }
    await prisma.$disconnect();
  });
  let token;
  let id;
  const task = { title: 'テスト課題<script>alert(1)</script>', course: 'テスト授業', dueDate: '2026-12-01', minutes: '20', memo: '1行目\n2行目' };

  await t.test('画面を表示でき、トークンとCookieが発行される', async () => {
    const result = await a.request('/tasks/new');
    assert.equal(result.status, 200);
    token = result.html.match(/name="csrfToken" value="([^"]+)"/)[1];
    assert.match(a.getCookie(), /^kadai_visitor=/);
    assert.match(result.headers.get('set-cookie'), /httponly/i);
    assert.match(result.headers.get('content-security-policy'), /script-src 'none'/);
  });
  await t.test('空欄・存在しない日付・不正な作業時間を拒否する', async () => {
    for (const data of [{ title: '' }, { dueDate: '2026-02-30' }, { dueDate: '2026-99-99' }, { minutes: '-1' }, { minutes: '1.5' }]) {
      assert.equal((await a.request('/tasks/new', { ...task, ...data, csrfToken: token })).status, 400);
    }
  });
  await t.test('登録した課題が再表示され、HTMLは文字として表示される', async () => {
    const result = await a.request('/tasks/new', { ...task, csrfToken: token });
    assert.equal(result.status, 303);
    const list = await a.request('/');
    assert.match(list.html, /テスト課題&lt;script&gt;/);
    assert.doesNotMatch(list.html, /<script>alert/);
    id = list.html.match(/href="\/tasks\/(\d+)\/edit"/)[1];
    const saved = await prisma.task.findUnique({ where: { id: Number(id) } });
    assert.equal(saved.title, task.title);
    assert.equal(saved.memo, task.memo);
  });
  await t.test('時間と完了状態で絞り込める', async () => {
    assert.match((await a.request('/?time=30')).html, /テスト課題/);
    assert.doesNotMatch((await a.request('/?status=completed')).html, /テスト課題/);
  });
  await t.test('別の利用者は一覧・編集・更新・削除にアクセスできない', async () => {
    const page = await b.request('/tasks/new');
    const otherToken = page.html.match(/name="csrfToken" value="([^"]+)"/)[1];
    assert.doesNotMatch((await b.request('/')).html, /テスト課題/);
    assert.equal((await b.request(`/tasks/${id}/edit`)).status, 404);
    for (const operation of ['edit', 'complete', 'delete']) {
      assert.equal((await b.request(`/tasks/${id}/${operation}`, { ...task, csrfToken: otherToken, completed: 'true' })).status, 404);
    }
  });
  await t.test('トークンなしの変更とGETによる完了操作を拒否する', async () => {
    assert.equal((await a.request(`/tasks/${id}/delete`, {})).status, 403);
    assert.equal((await a.request(`/tasks/${id}/complete`)).status, 405);
    assert.equal((await a.request('/unknown')).status, 404);
  });
  await t.test('編集と完了・未完了への変更が保存される', async () => {
    assert.equal((await a.request(`/tasks/${id}/edit`, { ...task, title: '変更した課題', minutes: '45', csrfToken: token })).status, 303);
    assert.doesNotMatch((await a.request('/?time=30')).html, /変更した課題/);
    assert.match((await a.request('/?time=60')).html, /変更した課題/);
    assert.equal((await a.request(`/tasks/${id}/complete`, { completed: 'true', csrfToken: token })).status, 303);
    assert.doesNotMatch((await a.request('/')).html, /変更した課題/);
    assert.match((await a.request('/?status=completed')).html, /変更した課題/);
    await a.request(`/tasks/${id}/complete`, { completed: 'false', csrfToken: token });
    assert.match((await a.request('/')).html, /変更した課題/);
  });
  await t.test('削除確認画面では消えず、送信後に削除される', async () => {
    assert.equal((await a.request(`/tasks/${id}/delete`)).status, 200);
    assert.match((await a.request('/')).html, /変更した課題/);
    assert.equal((await a.request(`/tasks/${id}/delete`, { csrfToken: token })).status, 303);
    assert.doesNotMatch((await a.request('/?status=all')).html, /変更した課題/);
    assert.equal(await prisma.task.findUnique({ where: { id: Number(id) } }), null);
  });
});
