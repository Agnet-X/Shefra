import { io, type Socket } from 'socket.io-client';

const TOKEN_STORAGE_KEY = 'shefra_player_token';
const ROOM_STORAGE_KEY = 'shefra_last_room';
const NICK_STORAGE_KEY = 'shefra_last_nickname';
const LANG_STORAGE_KEY = 'shefra_lang';
const THEME_STORAGE_KEY = 'shefra_theme';
const MUTE_STORAGE_KEY = 'shefra_muted';

/**
 * Configurable server URL for Phase 2/3 (Electron desktop app connects to hosted server).
 * On the web version, leave VITE_SERVER_URL empty so it connects to the same origin.
 */
export function getServerUrl(): string | undefined {
  const configured = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim();
  return configured ? configured : undefined;
}

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    const serverUrl = getServerUrl();
    socketInstance = io(serverUrl, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 600,
      reconnectionDelayMax: 3000,
    });
  }
  return socketInstance;
}

export function getStoredToken(): string {
  try {
    let token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) {
      token =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID().replace(/-/g, '')
          : Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    }
    return token;
  } catch {
    return '';
  }
}

export function saveStoredToken(token: string) {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function getStoredRoom(): string {
  try {
    return localStorage.getItem(ROOM_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveStoredRoom(code: string) {
  try {
    if (code) localStorage.setItem(ROOM_STORAGE_KEY, code);
    else localStorage.removeItem(ROOM_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getStoredNickname(): string {
  try {
    return localStorage.getItem(NICK_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveStoredNickname(nick: string) {
  try {
    localStorage.setItem(NICK_STORAGE_KEY, nick);
  } catch {
    // ignore
  }
}

export function getStoredLang(): 'ar' | 'en' {
  try {
    const val = localStorage.getItem(LANG_STORAGE_KEY);
    return val === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

export function saveStoredLang(lang: 'ar' | 'en') {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // ignore
  }
}

export function getStoredTheme(): 'light' | 'dark' {
  try {
    const val = localStorage.getItem(THEME_STORAGE_KEY);
    if (val === 'dark' || val === 'light') return val;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveStoredTheme(theme: 'light' | 'dark') {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore
  }
}

export function getStoredMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveStoredMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // ignore
  }
}
