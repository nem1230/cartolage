import type { ReactElement } from 'react';
import type { ShellTheme } from './store';

export interface ThemeToggleProps {
  theme: ShellTheme;
  onChange: (theme: ShellTheme) => void;
}

export function ThemeToggle({ theme, onChange }: ThemeToggleProps): ReactElement {
  const night = theme === 'night';
  return (
    <button
      type="button"
      className="cl-button cl-theme-toggle"
      role="switch"
      aria-checked={night}
      aria-label="Night map theme"
      onClick={() => onChange(night ? 'light' : 'night')}
    >
      {night ? 'Night' : 'Light'}
    </button>
  );
}
