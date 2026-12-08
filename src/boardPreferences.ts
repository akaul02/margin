export const readPref = <T>(key: string, fallback: T, valid: (value: unknown) => value is T): T => {
  try {
    const raw = localStorage.getItem(key);
    const value: unknown = raw ? JSON.parse(raw) : undefined;
    return valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
};
export const writePref = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* View preferences only. */
  }
};

export const rememberedName = () => {
  try {
    return localStorage.getItem('margin-name') ?? '';
  } catch {
    return '';
  }
};
export const rememberName = (name: string) => {
  try {
    localStorage.setItem('margin-name', name.trim());
  } catch {
    /* Convenience only. */
  }
};
