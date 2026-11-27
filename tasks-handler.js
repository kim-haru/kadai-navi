'use strict';
const crypto = require('node:crypto');
const Cookies = require('cookies');
const { PrismaClient } = require('@prisma/client');
const util = require('./handler-util');
const prisma = new PrismaClient();

// 入力の確認はブラウザだけでなく、サーバーでも行う。
function validate(form) {
  const task = {
    title: (form.get('title') || '').trim(),
    course: (form.get('course') || '').trim(),
    dueDate: form.get('dueDate') || '',
    minutes: Number(form.get('minutes')),
    memo: (form.get('memo') || '').trim()
  };
  let error = '';
  if (!task.title || task.title.length > 100) error = '課題名を100文字以内で入力してください。';
  else if (!task.course || task.course.length > 100) error = '授業名を100文字以内で入力してください。';
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(task.dueDate) || task.dueDate < '2000-01-01' || task.dueDate > '2099-12-31') error = '締切を2000年から2099年の範囲で入力してください。';
  else if (isNaN(new Date(task.dueDate).getTime()) || new Date(task.dueDate).toISOString().slice(0, 10) !== task.dueDate) error = '実在する日付を入力してください。';
  else if (!Number.isInteger(task.minutes) || task.minutes < 1 || task.minutes > 10080) error = '作業時間を1〜10080分の整数で入力してください。';
  else if (task.memo.length > 1000) error = 'メモを1000文字以内で入力してください。';
  return { task, error };
}

async function handle(req, res, url) {
  if (url.pathname === '/health' && req.method === 'GET') {
    await prisma.visitor.count();
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('OK');
    return;
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    util.message(res, 405, '対応していない操作です', '画面のボタンから操作してください。');
    return;
  }
  const match = url.pathname.match(/^\/tasks\/([1-9]\d{0,9})\/(edit|complete|delete)$/);
  if (!['/', '/tasks/new', '/help'].includes(url.pathname) && !match) {
    util.message(res, 404, 'ページが見つかりません', '課題一覧に戻って操作してください。');
    return;
  }

  // 推測しにくい番号をCookieに保存し、利用者ごとの課題を分ける。
  const secure = process.env.NODE_ENV === 'production';
  const cookies = new Cookies(req, res, { secure });
  const visitorId = cookies.get('kadai_visitor');
  let visitor = null;
  if (visitorId && /^[a-f0-9-]{36}$/.test(visitorId)) {
    visitor = await prisma.visitor.findUnique({ where: { id: visitorId } });
  }
  if (!visitor) {
    if (req.method === 'POST') {
      util.message(res, 403, 'もう一度開き直してください', 'Cookieを有効にし、課題一覧を開いてから操作してください。');
      return;
    }
    visitor = await prisma.visitor.create({
      data: { id: crypto.randomUUID(), csrfToken: crypto.randomBytes(32).toString('hex') }
    });
  }
  cookies.set('kadai_visitor', visitor.id, {
    httpOnly: true, sameSite: 'lax', secure, path: '/', maxAge: 30 * 86400000
  });

  let form;
  if (req.method === 'POST') {
    if (!(req.headers['content-type'] || '').startsWith('application/x-www-form-urlencoded')) {
      util.message(res, 415, 'フォームの形式が違います', '画面のフォームから送信してください。');
      return;
    }
    form = await util.readForm(req);
    if (!form) {
      util.message(res, 413, '入力内容が長すぎます', '入力内容を短くしてください。');
      return;
    }
    // 他のサイトから勝手に送信されないよう、トークンを照合する。
    if (form.get('csrfToken') !== visitor.csrfToken) {
      util.message(res, 403, '送信を確認できませんでした', 'ページを開き直して、もう一度操作してください。');
      return;
    }
  }
  const common = { csrfToken: visitor.csrfToken };

  if (url.pathname === '/help' && req.method === 'GET') {
    util.render(res, 'help', { pageTitle: '使い方' });
    return;
  }
  if (url.pathname === '/' && req.method === 'GET') {
    const status = ['pending', 'completed', 'all'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : 'pending';
    const time = ['30', '60'].includes(url.searchParams.get('time')) ? url.searchParams.get('time') : '';
    const allTasks = await prisma.task.findMany({
      where: { visitorId: visitor.id }, orderBy: [{ dueDate: 'asc' }, { id: 'asc' }]
    });
    let remainingMinutes = 0;
    let pendingCount = 0;
    allTasks.forEach(task => {
      if (!task.completed) { pendingCount++; remainingMinutes += task.minutes; }
      task.dueLabel = util.getDueLabel(task.dueDate, task.completed);
      task.urgent = !task.completed && task.dueDate <= util.getToday();
    });
    const tasks = allTasks.filter(task => {
      if (status === 'pending' && task.completed) return false;
      if (status === 'completed' && !task.completed) return false;
      if (time && task.minutes > Number(time)) return false;
      return true;
    });
    util.render(res, 'list', { ...common, pageTitle: '課題一覧', tasks, status, time, pendingCount, remainingMinutes, totalCount: allTasks.length, today: util.getToday() });
    return;
  }
  if (url.pathname === '/tasks/new') {
    if (req.method === 'GET') {
      util.render(res, 'form', { ...common, pageTitle: '課題を追加', task: { dueDate: util.getToday(), minutes: 30 }, action: '/tasks/new', error: '' });
    } else {
      const { task, error } = validate(form);
      if (error) util.render(res, 'form', { ...common, pageTitle: '課題を追加', task, action: '/tasks/new', error }, 400);
      else {
        await prisma.task.create({ data: { ...task, visitorId: visitor.id } });
        util.redirect(res, '/');
      }
    }
    return;
  }
  if (match) {
    const id = Number(match[1]);
    if (id > 2147483647) {
      util.message(res, 404, '課題が見つかりません', '課題一覧から操作してください。');
      return;
    }
    // 番号だけで検索せず、自分の課題であることも確認する。
    const task = await prisma.task.findFirst({ where: { id, visitorId: visitor.id } });
    if (!task) {
      util.message(res, 404, '課題が見つかりません', '削除済みか、このブラウザで登録した課題ではありません。');
      return;
    }
    const operation = match[2];
    if (operation === 'edit') {
      if (req.method === 'GET') util.render(res, 'form', { ...common, pageTitle: '課題を編集', task, action: url.pathname, error: '' });
      else {
        const result = validate(form);
        if (result.error) util.render(res, 'form', { ...common, pageTitle: '課題を編集', task: result.task, action: url.pathname, error: result.error }, 400);
        else {
          await prisma.task.updateMany({ where: { id, visitorId: visitor.id }, data: result.task });
          util.redirect(res, '/');
        }
      }
      return;
    }
    if (operation === 'delete') {
      if (req.method === 'GET') util.render(res, 'delete', { ...common, pageTitle: '削除の確認', task });
      else {
        await prisma.task.deleteMany({ where: { id, visitorId: visitor.id } });
        util.redirect(res, '/');
      }
      return;
    }
    if (operation === 'complete' && req.method === 'POST') {
      if (!['true', 'false'].includes(form.get('completed'))) {
        util.message(res, 400, '操作を確認できませんでした', '一覧からもう一度操作してください。');
        return;
      }
      await prisma.task.updateMany({ where: { id, visitorId: visitor.id }, data: { completed: form.get('completed') === 'true' } });
      util.redirect(res, '/');
      return;
    }
  }
  util.message(res, 405, '対応していない操作です', '画面のボタンから操作してください。');
}

module.exports = { handle };
