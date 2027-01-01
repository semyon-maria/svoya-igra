import { createContext, useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Snowflake } from '../icons';
import { appAssetUrl } from '../lib/api';

export type InterfaceTheme = 'classic' | 'winter';
const storageKey = 'svoya-interface-theme';

function getInitialTheme(): InterfaceTheme {
  try {
    return window.localStorage.getItem(storageKey) === 'winter' ? 'winter' : 'classic';
  } catch {
    return 'classic';
  }
}

interface ThemeContextValue {
  theme: InterfaceTheme;
  winter: boolean;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const snowfall = [
  { left: 2.5, size: 22, duration: 25, delay: -17, drift: 34, sway: -18, opacity: .68, fine: true },
  { left: 8, size: 13, duration: 29, delay: -4, drift: -26, sway: 18, opacity: .52, fine: false },
  { left: 14.5, size: 26, duration: 32, delay: -23, drift: 42, sway: -24, opacity: .45, fine: false },
  { left: 23, size: 15, duration: 21, delay: -8, drift: -34, sway: 22, opacity: .62, fine: false },
  { left: 27.5, size: 12, duration: 27, delay: -19, drift: 22, sway: -14, opacity: .58, fine: true },
  { left: 36, size: 24, duration: 30, delay: -11, drift: -38, sway: 20, opacity: .42, fine: true },
  { left: 42, size: 14, duration: 23, delay: -2, drift: 28, sway: -20, opacity: .6, fine: false },
  { left: 53, size: 28, duration: 34, delay: -28, drift: -44, sway: 26, opacity: .36, fine: true },
  { left: 60, size: 17, duration: 26, delay: -14, drift: 32, sway: -18, opacity: .54, fine: false },
  { left: 68.5, size: 13, duration: 22, delay: -6, drift: -24, sway: 16, opacity: .56, fine: true },
  { left: 74, size: 22, duration: 31, delay: -25, drift: 40, sway: -22, opacity: .48, fine: true },
  { left: 83, size: 15, duration: 24, delay: -9, drift: -30, sway: 18, opacity: .62, fine: false },
  { left: 91, size: 26, duration: 33, delay: -20, drift: 36, sway: -26, opacity: .4, fine: true },
  { left: 96.5, size: 14, duration: 28, delay: -13, drift: -22, sway: 14, opacity: .58, fine: false },
] as const;

const fairyLights = Array.from({ length: 18 }, (_, index) => ({
  id: index,
  left: ((index + 0.5) / 18) * 100,
  drop: 4 + Math.round(Math.sin((index / 17) * Math.PI * 3) * 6 + 6),
  delay: -((index * 0.7) % 4.5),
  warm: index % 4 !== 2,
}));

function WinterDecorations() {
  return (
    <div className="winter-decorations" aria-hidden="true">
      <div className="winter-aurora" />
      <div className="winter-bokeh">
        <i className="bokeh-a" />
        <i className="bokeh-b" />
        <i className="bokeh-c" />
      </div>
      <div className="winter-lights-strand">
        {fairyLights.map((bulb) => (
          <span
            key={bulb.id}
            className={`winter-bulb ${bulb.warm ? 'is-gold' : 'is-ruby'}`}
            style={{
              left: `${bulb.left}%`,
              top: `${bulb.drop}px`,
              animationDelay: `${bulb.delay}s`,
            }}
          />
        ))}
      </div>
      {snowfall.map((flake) => (
        <span
          className="winter-snowflake"
          key={flake.left}
          style={{
            left: `${flake.left}%`,
            width: `${flake.size}px`,
            height: `${flake.size}px`,
            animationDuration: `${flake.duration}s`,
            animationDelay: `${flake.delay}s`,
            '--snow-drift': `${flake.drift}px`,
            '--snow-sway': `${flake.sway}px`,
            '--snow-opacity': flake.opacity,
          } as CSSProperties}
        >
          <img
            src={flake.fine ? appAssetUrl('/assets/christmas/snow-crystal-fine.svg') : appAssetUrl('/assets/christmas/snow-crystal.svg')}
            alt=""
            width={flake.size}
            height={flake.size}
          />
        </span>
      ))}
      <img
        className="winter-garland"
        src={appAssetUrl('/assets/christmas/pine-garland.webp?v=2')}
        alt=""
        width="1920"
        height="517"
        fetchPriority="high"
      />
      <img
        className="winter-footer"
        src={appAssetUrl('/assets/christmas/pine-footer.webp?v=2')}
        alt=""
        width="1920"
        height="390"
      />
    </div>
  );
}

export function InterfaceThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<InterfaceTheme>(getInitialTheme);
  const winter = theme === 'winter';

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(storageKey, theme);
    } catch {
      // The visual setting still works when storage is unavailable.
    }
  }, [theme]);

  const toggleTheme = () => setTheme((current) => (current === 'winter' ? 'classic' : 'winter'));

  return (
    <ThemeContext.Provider value={{ theme, winter, toggleTheme }}>
      {winter && <WinterDecorations />}
      {children}
    </ThemeContext.Provider>
  );
}

export function InterfaceThemeToggle({ compact = false }: { compact?: boolean }) {
  const context = useContext(ThemeContext);
  const [localTheme, setLocalTheme] = useState<InterfaceTheme>(getInitialTheme);

  const winter = context ? context.winter : localTheme === 'winter';

  useEffect(() => {
    if (context) return;
    document.documentElement.dataset.theme = localTheme;
    try {
      window.localStorage.setItem(storageKey, localTheme);
    } catch {
      // Storage may be unavailable.
    }
  }, [context, localTheme]);

  const handleToggle = () => {
    if (context) context.toggleTheme();
    else setLocalTheme((current) => (current === 'winter' ? 'classic' : 'winter'));
  };

  return (
    <>
      <button
        type="button"
        className={`interface-theme-toggle ${winter ? 'is-winter' : ''} ${compact ? 'is-compact' : ''}`}
        aria-label={`Зимняя тема: ${winter ? 'включена' : 'выключена'}`}
        aria-pressed={winter}
        title={winter ? 'Вернуться к классической теме' : 'Включить новогоднее оформление'}
        onClick={handleToggle}
      >
        <Snowflake />
        <span className="theme-toggle-label">Новый год</span>
        <small>{winter ? 'ВКЛ' : 'ВЫКЛ'}</small>
      </button>
      {!context && winter && <WinterDecorations />}
    </>
  );
}
