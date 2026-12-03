import type { ReactElement } from 'react';
import { Ornament } from './ornament';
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
      <Ornament role="themeToggleIcon" className="cl-theme-toggle-icon" />
      {night ? 'Night' : 'Light'}
    </button>
  );
}
