import React from 'react';
import { useTheme, THEME_PRESETS, THEME_COLOR_IDS, ThemeColorId } from '../../contexts/ThemeContext';
import { useTranslation } from '../../contexts/LanguageContext';

const ThemePicker: React.FC = () => {
  const { themeColor, setThemeColor } = useTheme();
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap items-center gap-3 px-0.5">
      {THEME_COLOR_IDS.map((id: ThemeColorId) => {
        const preset = THEME_PRESETS[id];
        const isActive = themeColor === id;

        return (
          <button
            key={id}
            type="button"
            onClick={() => setThemeColor(id)}
            title={t(`theme.${id}`)}
            aria-label={t(`theme.${id}`)}
            aria-pressed={isActive}
            className="w-9 h-9 rounded-full transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:scale-105 active:scale-95"
            style={{
              background: preset.colors[500],
              border: isActive ? '2.5px solid var(--md-on-surface)' : '1px solid transparent',
            }}
          />
        );
      })}
    </div>
  );
};

export default ThemePicker;
