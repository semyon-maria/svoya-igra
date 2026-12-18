import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { Snowflake } from '../icons';
import { appAssetUrl } from '../lib/api';

type InterfaceTheme = 'classic' | 'winter';
const storageKey = 'svoya-interface-theme';

function getInitialTheme(): InterfaceTheme {
  try {
    return window.localStorage.getItem(storageKey) === 'winter' ? 'winter' : 'classic';
  } catch {
    return 'classic';
  }
}

const snowfall = [
  { left: 2.5, size: 22, duration: 25, delay: -17, drift: 34, sway: -18, opacity: .58, fine: true },
  { left: 8, size: 14, duration: 29, delay: -4, drift: -26, sway: 18, opacity: .5, fine: false },
  { left: 14.5, size: 24, duration: 32, delay: -23, drift: 42, sway: -24, opacity: .46, fine: false },
  { left: 23, size: 16, duration: 21, delay: -8, drift: -34, sway: 22, opacity: .62, fine: false },
  { left: 27.5, size: 13, duration: 27, delay: -19, drift: 22, sway: -14, opacity: .54, fine: true },
  { left: 36, size: 24, duration: 30, delay: -11, drift: -38, sway: 20, opacity: .48, fine: true },
  { left: 42, size: 15, duration: 23, delay: -2, drift: 28, sway: -20, opacity: .64, fine: false },
  { left: 53, size: 30, duration: 34, delay: -28, drift: -44, sway: 26, opacity: .4, fine: true },
  { left: 60, size: 18, duration: 26, delay: -14, drift: 32, sway: -18, opacity: .58, fine: false },
  { left: 68.5, size: 13, duration: 22, delay: -6, drift: -24, sway: 16, opacity: .56, fine: true },
  { left: 74, size: 24, duration: 31, delay: -25, drift: 40, sway: -22, opacity: .5, fine: true },
  { left: 83, size: 16, duration: 24, delay: -9, drift: -30, sway: 18, opacity: .62, fine: false },
  { left: 91, size: 27, duration: 33, delay: -20, drift: 36, sway: -26, opacity: .44, fine: true },
  { left: 96.5, size: 14, duration: 28, delay: -13, drift: -22, sway: 14, opacity: .56, fine: false },
] as const;

function WinterDecorations() {
  return (
    <div className="winter-decorations" aria-hidden="true">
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
        src={appAssetUrl('/assets/christmas/pine-garland.webp')}
        alt=""
        width="2400"
        height="360"
        fetchPriority="high"
      />
      <img
        className="winter-footer"
        src={appAssetUrl('/assets/christmas/pine-footer.webp')}
        alt=""
        width="2400"
        height="270"
      />
    </div>
  );
}

export function InterfaceThemeToggle() {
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

  return (
    <>
      <button
        type="button"
        className={`interface-theme-toggle ${winter ? 'is-winter' : ''}`}
        aria-label={`Зимняя тема: ${winter ? 'включена' : 'выключена'}`}
        aria-pressed={winter}
        title="Переключить зимнее и рождественское оформление"
        onClick={() => setTheme(winter ? 'classic' : 'winter')}
      >
        <Snowflake />
        <span>Зимняя тема</span>
        <small>{winter ? 'ВКЛ' : 'ВЫКЛ'}</small>
      </button>
      {winter && <WinterDecorations />}
    </>
  );
}
