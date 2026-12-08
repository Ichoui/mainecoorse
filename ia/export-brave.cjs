const { spawn } = require('node:child_process');
const { mkdir, mkdtemp, readFile, rename, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { parse } = require('dotenv');

const routes = [
  'articles',
  'articles?flag=qcoccitan',
  'articles?flag=quebec',
  'articles?flag=occitan',
  'recettes',
  'calendar/days',
  'calendar/divers',
  'courses',
  'notes',
  'settings',
  'settings/flag',
  'ping',
];

async function waitForPort(profile, browser) {
  const portFile = join(profile, 'DevToolsActivePort');
  for (let attempt = 0; attempt < 100; attempt++) {
    if (browser.exitCode !== null) throw new Error('Brave s’est fermé avant le démarrage');
    const contents = await readFile(portFile, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (contents) return Number(contents.split('\n')[0]);
    await delay(100);
  }
  throw new Error('Connexion au navigateur Brave indisponible');
}

async function connect(address) {
  const socket = new WebSocket(address);
  const pending = new Map();
  let nextId = 0;
  const observed = new Map();
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Network.responseReceived' && ['XHR', 'Fetch'].includes(message.params.type)) {
      const { url, status } = message.params.response;
      observed.set(url, status);
    }
    if (!pending.has(message.id)) return;
    const { resolve, reject, timeout } = pending.get(message.id);
    pending.delete(message.id);
    clearTimeout(timeout);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });

  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('Connexion DevTools impossible')), { once: true });
  });

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Brave ne répond pas à ${method}`));
      }, 30000);
      pending.set(id, { resolve, reject, timeout });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'Erreur dans Brave');
    return result.result.value;
  }

  return { socket, observed, send, evaluate };
}

async function capture(browser, origin, api) {
  await browser.send('Page.enable');
  await browser.send('Network.enable');
  await browser.send('Page.navigate', { url: origin });
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await browser.evaluate('location.origin') === new URL(origin).origin) break;
    if (attempt === 99) throw new Error('L’application ne s’est pas ouverte dans Brave');
    await delay(100);
  }

  return browser.evaluate(`Promise.all(${JSON.stringify(routes)}.map(async route => {
    const url = new URL(route, ${JSON.stringify(api)});
    const startedAt = new Date().toISOString();
    const response = await fetch(url, {
      headers: { maple: 'true' },
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
    });
    return { route, url: response.url, startedAt, status: response.status,
      contentType: response.headers.get('content-type'), body: await response.text() };
  }))`);
}

async function withBrave(operation) {
  const profile = await mkdtemp(join(tmpdir(), 'mainecoorse-brave-'));
  const executable = process.env.BRAVE_EXECUTABLE ?? '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
  const browserProcess = spawn(executable, [
    '--headless', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore' });

  let browser;
  try {
    const port = await Promise.race([
      waitForPort(profile, browserProcess),
      new Promise((_, reject) => browserProcess.once('error', reject)),
    ]);
    const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    browser = await connect(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
    return await operation(browser);
  } finally {
    browser?.socket.close();
    if (browserProcess.pid && browserProcess.exitCode === null) {
      const stopped = new Promise(resolve => browserProcess.once('exit', resolve));
      browserProcess.kill();
      await stopped;
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 2 });
  }
}

async function main() {
  const config = parse(await readFile(join(__dirname, '../apps/front/environments/.env.production')));
  const origin = process.env.MIGRATION_FRONT_URL ?? 'https://mainecoorse.web.app';
  const api = process.env.MIGRATION_API_URL ?? new URL(config.VITE_PREFIX, config.VITE_HOST).href;
  const output = process.env.MIGRATION_API_OUTPUT ?? 'api';
  if (!/^[\w-]+$/.test(output)) throw new Error('Nom de dossier de capture invalide');

  const { responses, observed } = await withBrave(async browser => {
    const responses = await capture(browser, origin, api);
    const observed = [...browser.observed.entries()].filter(([url]) => url.startsWith(api));
    return { responses, observed };
  });
  const exportsDir = join(__dirname, 'exports');
  await mkdir(exportsDir, { recursive: true, mode: 0o700 });
  const apiDir = await mkdtemp(join(exportsDir, '.api-'));
  const manifest = [];

  for (const response of responses) {
    const file = response.route.replaceAll(/[^\w-]+/g, '_') + '.json';
    await writeFile(join(apiDir, file), JSON.stringify(response, null, 2) + '\n', { mode: 0o600 });
    manifest.push({ route: response.route, status: response.status, file });
  }
  await writeFile(join(apiDir, 'manifest.json'), JSON.stringify({ origin, api, manifest, observed }, null, 2) + '\n', {
    mode: 0o600,
  });
  await rename(apiDir, join(exportsDir, output));
  console.log(JSON.stringify(manifest));
  if (responses.some(response => response.status < 200 || response.status >= 300)) process.exitCode = 1;
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { withBrave };
