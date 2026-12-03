import { describe, expect, it } from 'vitest';
import { resolveThemeTokens } from './resolve-theme';
import { lightTokens, nightMapTokens } from './tokens';

describe('resolveThemeTokens', () => {
  it('returns the skeleton defaults for each Theme when no config is given', () => {
    expect(resolveThemeTokens('light')).toEqual(lightTokens);
    expect(resolveThemeTokens('night')).toEqual(nightMapTokens);
    expect(resolveThemeTokens('light', {})).toEqual(lightTokens);
    expect(resolveThemeTokens('night', { theme: undefined, themeByMode: undefined })).toEqual(nightMapTokens);
  });

  it('applies `theme` to both Themes', () => {
    const config = { theme: { color: { accent: '#123456' } } };
    expect(resolveThemeTokens('light', config).color.accent).toBe('#123456');
    expect(resolveThemeTokens('night', config).color.accent).toBe('#123456');
  });

  it('applies `themeByMode` to its own Theme only', () => {
    const config = { themeByMode: { light: { color: { accent: '#111111' } }, night: { color: { accent: '#eeeeee' } } } };
    expect(resolveThemeTokens('light', config).color.accent).toBe('#111111');
    expect(resolveThemeTokens('night', config).color.accent).toBe('#eeeeee');

    const lightOnly = { themeByMode: { light: { color: { accent: '#111111' } } } };
    expect(resolveThemeTokens('night', lightOnly)).toEqual(nightMapTokens);
  });

  it('merges `themeByMode` after `theme`, keeping untouched `theme` values', () => {
    const config = {
      theme: { color: { accent: '#222222', danger: '#333333' } },
      themeByMode: { night: { color: { accent: '#444444' } } },
    };
    const light = resolveThemeTokens('light', config);
    const night = resolveThemeTokens('night', config);
    expect(light.color.accent).toBe('#222222');
    expect(night.color.accent).toBe('#444444');
    expect(night.color.danger).toBe('#333333');
    expect(night.color.text).toBe(nightMapTokens.color.text);
  });

  it('does not mutate the default tokens or the config', () => {
    const config = { theme: { color: { accent: '#222222' } }, themeByMode: { light: { color: { accent: '#111111' } } } };
    const configBefore = structuredClone(config);
    const lightBefore = structuredClone(lightTokens);
    resolveThemeTokens('light', config);
    expect(config).toEqual(configBefore);
    expect(lightTokens).toEqual(lightBefore);
  });
});
