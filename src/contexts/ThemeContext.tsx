import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '@/src/features/auth/AuthContext';
import type { ThemeMode } from '@/src/types/user';

const GLOBAL_THEME_STORAGE_KEY = 'forbiz:theme';
const userThemeStorageKey = (uid: string) => `forbiz:theme:user:${uid}`;

function readStoredTheme(key: string): ThemeMode | null {
  try {
    const val = window.localStorage.getItem(key);
    return val === 'dark' || val === 'light' ? val : null;
  } catch {
    return null;
  }
}

function writeStoredTheme(key: string, value: ThemeMode): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function applyThemeCssClasses(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('theme-dark', theme === 'dark');
  root.classList.toggle('theme-light', theme === 'light');
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}

interface ThemeContextValue {
  theme: ThemeMode;
  savingTheme: boolean;
  setTheme: (nextTheme: ThemeMode) => Promise<void>;
  toggleTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { profile, updateThemePreference } = useAuth();
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    if (typeof window === 'undefined') return 'light';
    return readStoredTheme(GLOBAL_THEME_STORAGE_KEY) ?? 'light';
  });
  const [savingTheme, setSavingTheme] = useState(false);

  const syncedUidRef = useRef<string | null>(null);
  const lastServerThemeRef = useRef<ThemeMode | null>(null);

  useLayoutEffect(() => {
    applyThemeCssClasses(theme);
  }, [theme]);

  useEffect(() => {
    const uid = profile?.uid ?? null;
    if (!uid) {
      syncedUidRef.current = null;
      lastServerThemeRef.current = null;
      return;
    }

    const serverTheme: ThemeMode =
      profile?.themePreference === 'dark' ? 'dark' : 'light';
    const localUserTheme = readStoredTheme(userThemeStorageKey(uid));

    if (syncedUidRef.current !== uid) {
      syncedUidRef.current = uid;
      lastServerThemeRef.current = serverTheme;

      if (serverTheme === 'dark') {
        setThemeState('dark');
        writeStoredTheme(GLOBAL_THEME_STORAGE_KEY, 'dark');
        writeStoredTheme(userThemeStorageKey(uid), 'dark');
      } else if (localUserTheme) {
        setThemeState(localUserTheme);
        writeStoredTheme(GLOBAL_THEME_STORAGE_KEY, localUserTheme);
        if (localUserTheme !== serverTheme) {
          void updateThemePreference(localUserTheme).catch(() => {});
        }
      } else {
        setThemeState(serverTheme);
        writeStoredTheme(GLOBAL_THEME_STORAGE_KEY, serverTheme);
        writeStoredTheme(userThemeStorageKey(uid), serverTheme);
      }
      return;
    }

    if (lastServerThemeRef.current !== serverTheme) {
      lastServerThemeRef.current = serverTheme;
      setThemeState(serverTheme);
      writeStoredTheme(GLOBAL_THEME_STORAGE_KEY, serverTheme);
      writeStoredTheme(userThemeStorageKey(uid), serverTheme);
    }
  }, [profile?.themePreference, profile?.uid, updateThemePreference]);

  const setTheme = useCallback(
    async (nextTheme: ThemeMode) => {
      setThemeState(nextTheme);
      applyThemeCssClasses(nextTheme);
      writeStoredTheme(GLOBAL_THEME_STORAGE_KEY, nextTheme);

      const uid = profile?.uid;
      if (uid) {
        writeStoredTheme(userThemeStorageKey(uid), nextTheme);
        lastServerThemeRef.current = nextTheme;
        setSavingTheme(true);
        try {
          await updateThemePreference(nextTheme);
        } finally {
          setSavingTheme(false);
        }
      }
    },
    [profile?.uid, updateThemePreference],
  );

  const toggleTheme = useCallback(async () => {
    await setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [setTheme, theme]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        savingTheme,
        setTheme,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme harus digunakan di dalam ThemeProvider.');
  }
  return ctx;
}
