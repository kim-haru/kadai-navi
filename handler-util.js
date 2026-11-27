'use strict';
const path = require('node:path');
const pug = require('pug');

function render(res, view, data, status = 200) {
  const html = pug.renderFile(path.join(__dirname, 'views', view + '.pug'), data);
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}

function redirect(res, location) {
  // 投稿後に一覧へ移動し、再読み込みによる再投稿を防ぐ。
  res.writeHead(303, { Location: location });
  res.end();
}

function message(res, status, title, text) {
  render(res, 'message', { pageTitle: title, title, text }, status);
}

// フォームをdataイベントで受け取り、URLSearchParamsで読み取る。
function readForm(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= 16384) body += chunk;
    });
    req.on('end', () => {
      if (size > 16384) resolve(null);
      else resolve(new URLSearchParams(body));
    });
    req.on('error', reject);
  });
}

function getToday() {
  // サーバーの地域に依存せず、日本時間の今日を求める。
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function getDueLabel(date, completed) {
  if (completed) return '完了';
  const days = Math.round((new Date(date) - new Date(getToday())) / 86400000);
  if (days < 0) return '期限切れ';
  if (days === 0) return '今日締切';
  if (days === 1) return '明日締切';
  return `あと${days}日`;
}

module.exports = { render, redirect, message, readForm, getToday, getDueLabel };
