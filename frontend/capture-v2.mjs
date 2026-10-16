import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'dist');
const outDir = path.join(__dirname, '../docs/screenshots');

// 1. Simple static file server
const mimeTypes = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
};

const server = http.createServer((req, res) => {
  let reqPath = req.url.split('?')[0];
  if (reqPath.endsWith('/')) reqPath += 'index.html';
  if (!path.extname(reqPath)) reqPath += '/index.html';

  const filePath = path.join(distDir, reqPath);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } else {
    res.writeHead(404);
    res.end('Not Found');
  }
});

server.listen(4321, async () => {
  console.log('Static preview server running on http://127.0.0.1:4321');

  // Launch headless Chrome
  const tmpProfile = fs.mkdtempSync(path.join('/tmp', 'chrome-profile-'));
  const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
    '--headless=new',
    '--remote-debugging-port=9223',
    '--user-data-dir=' + tmpProfile,
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
  ]);

  let connected = false;
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch('http://127.0.0.1:9223/json/version');
      if (res.ok) {
        connected = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!connected) throw new Error('Could not connect to Chrome on port 9223');

  try {
    const pagesToCapture = [
      {
        url: 'http://127.0.0.1:4321/',
        name: 'v2-desktop-1440.png',
        width: 1440,
        mobile: false,
      },
      {
        url: 'http://127.0.0.1:4321/',
        name: 'v2-mobile-390.png',
        width: 390,
        mobile: true,
      },
      {
        url: 'http://127.0.0.1:4321/register',
        name: 'v2-register-1440.png',
        width: 1440,
        mobile: false,
      },
    ];

    for (const p of pagesToCapture) {
      console.log(`\nCapturing ${p.name} from ${p.url} (${p.width}px)...`);
      const tabRes = await fetch('http://127.0.0.1:9223/json/new?' + encodeURIComponent(p.url), { method: 'PUT' });
      const tab = await tabRes.json();
      const ws = new WebSocket(tab.webSocketDebuggerUrl);

      let id = 1;
      const send = (method, params = {}) =>
        new Promise((resolve) => {
          const curId = id++;
          const handler = (event) => {
            const msg = JSON.parse(event.data);
            if (msg.id === curId) {
              ws.removeEventListener('message', handler);
              resolve(msg.result);
            }
          };
          ws.addEventListener('message', handler);
          ws.send(JSON.stringify({ id: curId, method, params }));
        });

      await new Promise((r) => (ws.onopen = r));
      await send('Page.enable');
      await send('DOM.enable');

      await send('Emulation.setDeviceMetricsOverride', {
        width: p.width,
        height: p.mobile ? 844 : 1000,
        deviceScaleFactor: 1,
        mobile: p.mobile,
      });

      await new Promise((r) => setTimeout(r, 1500));

      const evalHeight = await send('Runtime.evaluate', {
        expression: 'Math.max(document.body.scrollHeight, document.documentElement.scrollHeight)',
      });
      const fullHeight = evalHeight?.result?.value || (p.mobile ? 7000 : 4500);
      console.log(`Measured full height: ${fullHeight}px`);

      await send('Emulation.setDeviceMetricsOverride', {
        width: p.width,
        height: fullHeight,
        deviceScaleFactor: 1,
        mobile: p.mobile,
      });
      await new Promise((r) => setTimeout(r, 600));

      const ss = await send('Page.captureScreenshot', {
        format: 'png',
        fromSurface: true,
      });

      const outPath = path.join(outDir, p.name);
      fs.writeFileSync(outPath, Buffer.from(ss.data, 'base64'));
      console.log(`Saved screenshot to: ${outPath}`);

      ws.close();
      await fetch(`http://127.0.0.1:9223/json/close/${tab.id}`);
    }

    console.log('\nAll V2 implementation screenshots captured successfully!');
  } finally {
    chrome.kill();
    server.close();
  }
});
