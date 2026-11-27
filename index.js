'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { handle } = require('./tasks-handler');
const util = require('./handler-util');

// 授業と同じく、URLとHTTPメソッドで処理を分ける。
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; img-src 'self' data:; script-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");

  try {
    const url = new URL(req.url, 'http://localhost');
    console.info(`[${new Date().toISOString()}] ${req.method} ${url.pathname}`);
    if (url.pathname === '/style.css' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
      fs.createReadStream(path.join(__dirname, 'public/style.css')).pipe(res);
      return;
    }
    await handle(req, res, url);
  } catch (error) {
    // 接続先や入力内容などの秘密情報をログに残さない。
    console.error('リクエストの処理に失敗しました。', error.code || error.name);
    if (!res.headersSent) util.message(res, 500, '処理できませんでした', '時間をおいて、もう一度お試しください。');
    else res.end();
  }
});

const port = process.env.PORT || 8000;
server.listen(port, '0.0.0.0', () => console.info(`Listening on ${port}`));
