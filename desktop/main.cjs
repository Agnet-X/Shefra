const { app, BrowserWindow, Menu, ipcMain, shell } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const DEFAULT_CONFIG = loadBundledConfig();
const USER_SETTINGS_FILE = path.join(app.getPath('userData'), 'shefra-settings.json');
const AUTH_POPUP_HOSTS = [
  'accounts.google.com',
  'oauth2.googleapis.com',
  'apis.google.com',
  'ssl.gstatic.com',
];

let mainWindow = null;
let cancelActiveAuth = null;

const RELEASE_VERSION_URL =
  'https://github.com/Agnet-X/Shefra/releases/latest/download/version.json';
const DEFAULT_EXE_URL =
  'https://github.com/Agnet-X/Shefra/releases/latest/download/Shefra-Setup.exe';

function loadBundledConfig() {
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      appUrl: typeof parsed.appUrl === 'string' ? parsed.appUrl : 'https://shafra-game.vercel.app',
      version: typeof parsed.version === 'string' ? parsed.version : '1.0.0',
      build: Number.isFinite(Number(parsed.build)) ? Number(parsed.build) : 0,
    };
  } catch {
    return { appUrl: 'https://shafra-game.vercel.app', version: '1.0.0', build: 0 };
  }
}

function normalizeAppUrl(candidate) {
  if (typeof candidate !== 'string') return null;
  const trimmed = candidate.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) return null;
    parsed.hash = '';
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function getSavedAppUrl() {
  const fromEnv = normalizeAppUrl(process.env.SHEFRA_APP_URL);
  if (fromEnv) return fromEnv;
  try {
    if (fs.existsSync(USER_SETTINGS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(USER_SETTINGS_FILE, 'utf8'));
      const saved = normalizeAppUrl(parsed.appUrl);
      if (saved) return saved;
    }
  } catch {
    // ignore corrupt settings file
  }
  return normalizeAppUrl(DEFAULT_CONFIG.appUrl) || 'https://shafra-game.vercel.app';
}

function saveAppUrl(url) {
  const valid = normalizeAppUrl(url);
  if (!valid) return null;
  fs.mkdirSync(path.dirname(USER_SETTINGS_FILE), { recursive: true });
  fs.writeFileSync(USER_SETTINGS_FILE, JSON.stringify({ appUrl: valid }, null, 2), 'utf8');
  return valid;
}

function isAuthPopupUrl(rawUrl, appOrigin) {
  if (!rawUrl || rawUrl === 'about:blank') return true;
  try {
    const parsed = new URL(rawUrl);
    if (appOrigin && parsed.origin === appOrigin) return true;
    const host = parsed.hostname.toLowerCase();
    if (AUTH_POPUP_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return true;
    if (host.endsWith('.firebaseapp.com') || host.endsWith('.web.app')) return true;
    return false;
  } catch {
    return false;
  }
}

function buildCleanUserAgent(defaultUA) {
  return defaultUA
    .replace(/\sElectron\/[^\s]+/gi, '')
    .replace(/\sshefra-desktop\/[^\s]+/gi, '');
}

function showErrorScreen(win, failedUrl, reason) {
  const current = normalizeAppUrl(failedUrl) || getSavedAppUrl();
  win.loadFile(path.join(__dirname, 'error.html'), {
    query: {
      url: current,
      reason: reason || '',
    },
  });
}

function extractRoomCode(argvOrUrl) {
  const str = Array.isArray(argvOrUrl) ? argvOrUrl.join(' ') : String(argvOrUrl || '');
  const match = str.match(/shefra:\/\/room\/([A-HJ-NP-Z2-9]{5})/i);
  return match ? match[1].toUpperCase() : null;
}

function loadGame(win, roomCode) {
  const baseUrl = getSavedAppUrl();
  const targetUrl = roomCode ? `${baseUrl}/?room=${encodeURIComponent(roomCode)}` : baseUrl;
  win.loadURL(targetUrl).catch((err) => {
    showErrorScreen(win, baseUrl, err?.message || 'Could not reach the server');
  });
}

function createWindow(initialRoomCode) {
  Menu.setApplicationMenu(null);

  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 620,
    title: 'شفرة — Shefra',
    backgroundColor: '#0B1120',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.removeMenu();

  const cleanUA = buildCleanUserAgent(win.webContents.getUserAgent());
  win.webContents.setUserAgent(cleanUA);

  win.once('ready-to-show', () => {
    win.show();
  });

  // Allow Firebase/Google sign-in popups to stay in Electron so window.opener resolves;
  // route unrelated external links to the system browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    let appOrigin = '';
    try {
      appOrigin = new URL(getSavedAppUrl()).origin;
    } catch {
      appOrigin = '';
    }

    if (isAuthPopupUrl(url, appOrigin)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          parent: win,
          modal: false,
          backgroundColor: '#ffffff',
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }

    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('did-create-window', (childWin) => {
    childWin.webContents.setUserAgent(cleanUA);
  });

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return; // ignore aborted navigations
    if (validatedURL && validatedURL.startsWith('file://')) return;
    showErrorScreen(win, validatedURL || getSavedAppUrl(), `${errorDescription} (${errorCode})`);
  });

  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      event.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    } else if (input.key === 'F5' || ((input.control || input.meta) && input.key.toLowerCase() === 'r')) {
      event.preventDefault();
      loadGame(win);
    } else if ((input.control || input.meta) && input.key.toLowerCase() === 'q') {
      event.preventDefault();
      app.quit();
    }
  });

  loadGame(win, initialRoomCode);
  return win;
}

function startBrowserAuthLoopback(win) {
  if (cancelActiveAuth) {
    cancelActiveAuth();
    cancelActiveAuth = null;
  }

  return new Promise((resolve) => {
    const baseUrl = getSavedAppUrl();
    let appOrigin = '';
    try {
      appOrigin = new URL(baseUrl).origin;
    } catch {
      resolve({ ok: false, error: 'Invalid app URL' });
      return;
    }

    const expectedState = crypto.randomBytes(24).toString('hex');
    const expectedStateBuf = Buffer.from(expectedState, 'utf8');
    let settled = false;
    let timeoutId = null;

    const cleanup = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = null;
      try {
        server.close();
      } catch {
        // ignore
      }
      if (cancelActiveAuth === cancelFn) {
        cancelActiveAuth = null;
      }
    };

    const finish = (result) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const cancelFn = () => finish({ ok: false, error: 'cancelled' });
    cancelActiveAuth = cancelFn;

    const setCorsHeaders = (res, reqOrigin) => {
      if (reqOrigin && reqOrigin === appOrigin) {
        res.setHeader('Access-Control-Allow-Origin', appOrigin);
      }
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
      res.setHeader('Vary', 'Origin');
    };

    const server = http.createServer((req, res) => {
      const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
      setCorsHeaders(res, reqOrigin);

      if (req.url !== '/callback') {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false }));
        return;
      }

      if (req.method === 'OPTIONS') {
        if (reqOrigin !== appOrigin) {
          res.writeHead(403);
          res.end();
          return;
        }
        res.writeHead(204);
        res.end();
        return;
      }

      if (req.method !== 'POST' || reqOrigin !== appOrigin) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Forbidden' }));
        return;
      }

      let rawBody = '';
      req.on('data', (chunk) => {
        rawBody += chunk;
        if (rawBody.length > 32768) {
          req.destroy();
        }
      });

      req.on('end', () => {
        try {
          const parsed = JSON.parse(rawBody);
          const gotState = typeof parsed.state === 'string' ? parsed.state : '';
          const gotStateBuf = Buffer.from(gotState, 'utf8');
          const stateMatches =
            gotStateBuf.length === expectedStateBuf.length &&
            crypto.timingSafeEqual(gotStateBuf, expectedStateBuf);

          if (!stateMatches || typeof parsed.idToken !== 'string' || !parsed.idToken) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'Invalid auth payload' }));
            return;
          }

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));

          if (win && !win.isDestroyed()) {
            if (win.isMinimized()) win.restore();
            win.show();
            win.focus();
          }

          finish({
            ok: true,
            idToken: parsed.idToken,
            accessToken: typeof parsed.accessToken === 'string' ? parsed.accessToken : undefined,
          });
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Invalid JSON' }));
        }
      });
    });

    server.on('error', (err) => {
      finish({ ok: false, error: err?.message || 'Loopback server error' });
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        finish({ ok: false, error: 'Could not bind local port' });
        return;
      }

      const authUrl = `${baseUrl}/?desktop_auth=1&port=${addr.port}&state=${encodeURIComponent(expectedState)}`;
      void shell.openExternal(authUrl).catch((err) => {
        finish({ ok: false, error: err?.message || 'Could not open browser' });
      });

      timeoutId = setTimeout(() => {
        finish({ ok: false, error: 'timeout' });
      }, 3 * 60 * 1000);
    });
  });
}

async function checkForDesktopUpdate() {
  const currentVersion = DEFAULT_CONFIG.version || '1.0.0';
  const currentBuild = Number(DEFAULT_CONFIG.build) || 0;
  const fallbackUrl = `${getSavedAppUrl()}/version.json`;
  const candidates = [RELEASE_VERSION_URL, fallbackUrl];

  for (const base of candidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(`${base}?t=${Date.now()}`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = await res.json();
      const latestBuild = Number(data?.build) || 0;
      const latestVersion = typeof data?.version === 'string' ? data.version : currentVersion;
      const mandatory = data?.mandatory !== false;
      const downloadUrl =
        typeof data?.exeUrl === 'string' && data.exeUrl.startsWith('https://')
          ? data.exeUrl
          : DEFAULT_EXE_URL;

      if (latestBuild > currentBuild) {
        return {
          updateRequired: true,
          mandatory,
          currentVersion,
          currentBuild,
          latestVersion,
          latestBuild,
          downloadUrl,
          notesAr: typeof data?.notesAr === 'string' ? data.notesAr : '',
          notesEn: typeof data?.notesEn === 'string' ? data.notesEn : '',
        };
      }

      return {
        updateRequired: false,
        mandatory: false,
        currentVersion,
        currentBuild,
        latestVersion,
        latestBuild,
        downloadUrl,
      };
    } catch {
      // try next source
    }
  }

  return {
    updateRequired: false,
    mandatory: false,
    offline: true,
    currentVersion,
    currentBuild,
    latestVersion: currentVersion,
    latestBuild: currentBuild,
    downloadUrl: DEFAULT_EXE_URL,
  };
}

ipcMain.handle('shefra:get-app-url', () => getSavedAppUrl());
ipcMain.handle('shefra:set-app-url', (_event, url) => {
  const saved = saveAppUrl(url);
  if (!saved) return { ok: false, error: 'الرابط لازم يبدأ بـ https://' };
  if (mainWindow && !mainWindow.isDestroyed()) {
    loadGame(mainWindow);
  }
  return { ok: true, url: saved };
});
ipcMain.handle('shefra:retry', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    loadGame(mainWindow);
  }
});
ipcMain.handle('shefra:start-browser-auth', () => startBrowserAuthLoopback(mainWindow));
ipcMain.handle('shefra:check-update', () => checkForDesktopUpdate());
ipcMain.handle('shefra:open-update-url', (_event, url) => {
  if (typeof url === 'string' && url.startsWith('https://')) {
    void shell.openExternal(url);
    return true;
  }
  return false;
});

// Single instance lock + custom shefra:// deep link support
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.setAsDefaultProtocolClient('shefra');

  app.on('second-instance', (_event, argv) => {
    const roomCode = extractRoomCode(argv);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      if (roomCode) loadGame(mainWindow, roomCode);
    }
  });

  app.whenReady().then(() => {
    const initialRoom = extractRoomCode(process.argv);
    mainWindow = createWindow(initialRoom);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createWindow(null);
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
