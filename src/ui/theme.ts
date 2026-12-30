import type { ThemePreference } from '../types/settings';

export type ResolvedTheme = 'light' | 'dark';

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  if (preference === 'light' || preference === 'dark') {
    return preference;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function applyThemeToElement(
  element: HTMLElement,
  preference: ThemePreference,
): ResolvedTheme {
  const resolved = resolveTheme(preference);
  element.setAttribute('data-theme', resolved);
  return resolved;
}

/**
 * Subscribes to OS/browser `prefers-color-scheme` changes so open WordLens surfaces
 * update immediately when the user's theme preference is set to `system`.
 */
export function subscribeSystemThemeChanges(
  onChange: (resolved: ResolvedTheme) => void,
): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }

  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const listener = (event: MediaQueryListEvent) => {
    onChange(event.matches ? 'dark' : 'light');
  };

  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', listener);
    return () => mediaQuery.removeEventListener('change', listener);
  }
  return () => {};
}
