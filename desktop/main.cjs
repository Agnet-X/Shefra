const { app, BrowserWindow, Menu, ipcMain, shell } = require('electron');
const fs = require('node:fs');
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

function loadBundledConfig() {
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return { appUrl: typeof parsed.appUrl === 'string' ? parsed.appUrl : 'https://shefra.vercel.app' };
  } catch {
    return { appUrl: 'https://shefra.vercel.app' };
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
  return normalizeAppUrl(DEFAULT_CONFIG.appUrl) || 'https://shefra.vercel.app';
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

function buildMenu(win) {
  const template = [
    {
      label: 'شفرة',
      submenu: [
        {
          label: 'إعادة التحميل (Reload)',
          accelerator: 'CmdOrCtrl+R',
          click: () => loadGame(win),
        },
        {
          label: 'تغيير رابط الموقع (Set Server URL)',
          click: () => showErrorScreen(win, getSavedAppUrl(), 'config'),
        },
        { type: 'separator' },
        {
          label: 'ملء الشاشة (Fullscreen)',
          accelerator: 'F11',
          click: () => win.setFullScreen(!win.isFullScreen()),
        },
        { type: 'separator' },
        {
          label: 'خروج (Quit)',
          accelerator: 'CmdOrCtrl+Q',
          click: () => app.quit(),
        },
      ],
    },
    {
      label: 'تحرير',
      submenu: [
        { role: 'undo', label: 'تراجع' },
        { role: 'redo', label: 'إعادة' },
        { type: 'separator' },
        { role: 'cut', label: 'قص' },
        { role: 'copy', label: 'نسخ' },
        { role: 'paste', label: 'لصق' },
        { role: 'selectAll', label: 'تحديد الكل' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow(initialRoomCode) {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 620,
    title: 'شفرة — Shefra',
    backgroundColor: '#0B1120',
    icon: path.join(__dirname, 'icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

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

  buildMenu(win);
  loadGame(win, initialRoomCode);
  return win;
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
