import type { ReactNode } from 'react';
import { AVATAR_PRESETS } from '../../shared/avatars';

// Блик в глазу делает персонажей живыми.
function eye(cx: number, cy: number, r = 2.7) {
  return <g><circle cx={cx} cy={cy} r={r} fill="#242424" /><circle cx={cx - r * 0.3} cy={cy - r * 0.32} r={r * 0.34} fill="#fff" /></g>;
}

function cheeks(ly = 38, left = 19, right = 45) {
  return <g fill="#F49AA2" opacity=".55"><ellipse cx={left} cy={ly} rx="3.4" ry="2.2" /><ellipse cx={right} cy={ly} rx="3.4" ry="2.2" /></g>;
}

export const AVATAR_ART: Record<string, ReactNode> = {
  fox: <>
    <polygon points="13,10 25,22 14,27" fill="#D86E2B" /><polygon points="51,10 39,22 50,27" fill="#D86E2B" />
    <polygon points="15,13 22,20 16,23" fill="#5B3424" /><polygon points="49,13 42,20 48,23" fill="#5B3424" />
    <circle cx="32" cy="34" r="20" fill="#E8843C" />
    <ellipse cx="23" cy="39" rx="10" ry="8.5" fill="#FFF4E6" /><ellipse cx="41" cy="39" rx="10" ry="8.5" fill="#FFF4E6" />
    {eye(25, 31)} {eye(39, 31)}
    <ellipse cx="32" cy="40" rx="3.6" ry="2.7" fill="#33251F" />
    <path d="M29 44 Q32 46.5 35 44" stroke="#33251F" strokeWidth="1.6" fill="none" strokeLinecap="round" />
  </>,
  panda: <>
    <circle cx="18" cy="17" r="8" fill="#2B2B2B" /><circle cx="46" cy="17" r="8" fill="#2B2B2B" />
    <circle cx="32" cy="35" r="21" fill="#FFFDF9" stroke="#E6E2DA" strokeWidth="1" />
    <ellipse cx="23" cy="32" rx="6" ry="7" fill="#2B2B2B" transform="rotate(18 23 32)" />
    <ellipse cx="41" cy="32" rx="6" ry="7" fill="#2B2B2B" transform="rotate(-18 41 32)" />
    <circle cx="23.5" cy="32" r="2.5" fill="#fff" /><circle cx="40.5" cy="32" r="2.5" fill="#fff" />
    <circle cx="24" cy="31.5" r="1.3" fill="#242424" /><circle cx="40" cy="31.5" r="1.3" fill="#242424" />
    <ellipse cx="32" cy="40" rx="3.8" ry="2.8" fill="#2B2B2B" />
    <path d="M28.5 44.5 Q32 47 35.5 44.5" stroke="#2B2B2B" strokeWidth="1.6" fill="none" strokeLinecap="round" />
  </>,
  frog: <>
    <circle cx="20" cy="20" r="10" fill="#7BC96F" /><circle cx="44" cy="20" r="10" fill="#7BC96F" />
    <circle cx="20" cy="20" r="7" fill="#F4FBEF" /><circle cx="44" cy="20" r="7" fill="#F4FBEF" />
    {eye(20, 20, 3.4)} {eye(44, 20, 3.4)}
    <ellipse cx="32" cy="37" rx="21" ry="16" fill="#7BC96F" />
    {cheeks(38, 18, 46)}
    <path d="M22 40 Q32 49 42 40" stroke="#2D5230" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    <circle cx="29" cy="33" r="1.1" fill="#3D6A3B" /><circle cx="35" cy="33" r="1.1" fill="#3D6A3B" />
  </>,
  penguin: <>
    <ellipse cx="15" cy="38" rx="5" ry="11" fill="#2B3A55" transform="rotate(18 15 38)" />
    <ellipse cx="49" cy="38" rx="5" ry="11" fill="#2B3A55" transform="rotate(-18 49 38)" />
    <ellipse cx="32" cy="34" rx="20" ry="23" fill="#2B3A55" />
    <ellipse cx="32" cy="40" rx="14" ry="16" fill="#F7FBFF" />
    <circle cx="25" cy="29" r="7" fill="#F7FBFF" /><circle cx="39" cy="29" r="7" fill="#F7FBFF" />
    {eye(25, 29)} {eye(39, 29)}
    <polygon points="28,34 36,34 32,40" fill="#F59E42" />
    <ellipse cx="23" cy="56" rx="6" ry="2.8" fill="#F59E42" /><ellipse cx="41" cy="56" rx="6" ry="2.8" fill="#F59E42" />
  </>,
  cat: <>
    <polygon points="14,25 13,9 28,18" fill="#9FA7B2" /><polygon points="50,25 51,9 36,18" fill="#9FA7B2" />
    <polygon points="17,21 16,13 24,19" fill="#F4B8C1" /><polygon points="47,21 48,13 40,19" fill="#F4B8C1" />
    <ellipse cx="32" cy="36" rx="21" ry="19" fill="#B4BCC6" />
    {eye(25, 33)} {eye(39, 33)} {cheeks(38)}
    <polygon points="29.5,37 34.5,37 32,40" fill="#EC8B9B" />
    <path d="M32 40 L32 42 M32 42 Q29 45 27 43 M32 42 Q35 45 37 43" stroke="#3B3B3B" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    <path d="M12 37 L20 38 M12 42 L20 41 M44 38 L52 37 M44 41 L52 42" stroke="#6E7580" strokeWidth="1.2" strokeLinecap="round" />
  </>,
  dog: <>
    <ellipse cx="14" cy="30" rx="7.5" ry="15" fill="#8B5E3C" transform="rotate(12 14 30)" />
    <ellipse cx="50" cy="30" rx="7.5" ry="15" fill="#8B5E3C" transform="rotate(-12 50 30)" />
    <circle cx="32" cy="33" r="20" fill="#C99362" />
    <ellipse cx="32" cy="40" rx="12" ry="10" fill="#F3E2CB" />
    {eye(25, 30)} {eye(39, 30)}
    <ellipse cx="32" cy="38" rx="4.2" ry="3.2" fill="#3B2820" />
    <path d="M32 41 L32 43 M27 43 Q32 47 37 43" stroke="#3B2820" strokeWidth="1.5" fill="none" strokeLinecap="round" />
    <path d="M29 45 Q32 53 35 45 Z" fill="#F07E8C" />
  </>,
  owl: <>
    <polygon points="13,22 17,8 27,17" fill="#8D6E63" /><polygon points="51,22 47,8 37,17" fill="#8D6E63" />
    <ellipse cx="32" cy="35" rx="21" ry="22" fill="#A1887F" />
    <circle cx="24" cy="29" r="8.5" fill="#FFF6D8" /><circle cx="40" cy="29" r="8.5" fill="#FFF6D8" />
    {eye(24, 29, 3.6)} {eye(40, 29, 3.6)}
    <polygon points="29,35 35,35 32,40" fill="#F0A030" />
    <path d="M25 45 L28 48 L31 45 M33 45 L36 48 L39 45" stroke="#7D6559" strokeWidth="1.6" fill="none" strokeLinecap="round" />
  </>,
  koala: <>
    <circle cx="13" cy="26" r="11" fill="#9AA4AC" /><circle cx="51" cy="26" r="11" fill="#9AA4AC" />
    <circle cx="13" cy="26" r="6.5" fill="#E8B4BC" /><circle cx="51" cy="26" r="6.5" fill="#E8B4BC" />
    <ellipse cx="32" cy="35" rx="19" ry="20" fill="#B0B9C0" />
    {eye(24, 32)} {eye(40, 32)}
    <ellipse cx="32" cy="39" rx="4.8" ry="6" fill="#3A3D40" />
    <path d="M29 47 Q32 49 35 47" stroke="#4A4E52" strokeWidth="1.5" fill="none" strokeLinecap="round" />
  </>,
  lion: <>
    {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => {
      const rad = (deg * Math.PI) / 180;
      return <circle key={deg} cx={32 + Math.cos(rad) * 20} cy={34 + Math.sin(rad) * 20} r="8.5" fill="#D98629" />;
    })}
    <circle cx="18" cy="23" r="4.5" fill="#F0B65B" /><circle cx="46" cy="23" r="4.5" fill="#F0B65B" />
    <circle cx="32" cy="34" r="17.5" fill="#F5C676" />
    {eye(25, 31)} {eye(39, 31)}
    <ellipse cx="32" cy="39" rx="9" ry="7" fill="#FCE4B8" />
    <polygon points="29,37 35,37 32,40.5" fill="#9C5430" />
    <path d="M32 40.5 L32 42.5 M29 44 Q32 46 35 44" stroke="#7A4225" strokeWidth="1.4" fill="none" strokeLinecap="round" />
  </>,
  bunny: <>
    <rect x="16" y="5" width="9" height="25" rx="4.5" fill="#FBF7F4" transform="rotate(-10 20 17)" />
    <rect x="39" y="5" width="9" height="25" rx="4.5" fill="#FBF7F4" transform="rotate(10 44 17)" />
    <rect x="18.5" y="8" width="4" height="17" rx="2" fill="#F5AFC2" transform="rotate(-10 20 17)" />
    <rect x="41.5" y="8" width="4" height="17" rx="2" fill="#F5AFC2" transform="rotate(10 44 17)" />
    <ellipse cx="32" cy="39" rx="19" ry="17" fill="#FBF7F4" />
    {eye(25, 35)} {eye(39, 35)} {cheeks(40)}
    <ellipse cx="32" cy="41" rx="2.8" ry="2.1" fill="#EC8FA4" />
    <rect x="30" y="43" width="4" height="4.5" rx="1" fill="#fff" stroke="#E0D5D0" strokeWidth=".8" />
  </>,
  robot: <>
    <rect x="31" y="7" width="2" height="8" fill="#7D909A" /><circle cx="32" cy="7" r="4" fill="#E8843C" />
    <rect x="9" y="26" width="5" height="12" rx="2" fill="#7D909A" /><rect x="50" y="26" width="5" height="12" rx="2" fill="#7D909A" />
    <rect x="13" y="15" width="38" height="36" rx="10" fill="#B8C7D0" stroke="#7D909A" strokeWidth="1.5" />
    <rect x="18" y="22" width="28" height="14" rx="7" fill="#2B3640" />
    <circle cx="26" cy="29" r="3.2" fill="#63E2E8" /><circle cx="38" cy="29" r="3.2" fill="#63E2E8" />
    <rect x="22" y="41" width="20" height="4" rx="2" fill="#7D909A" />
    <path d="M26 41 L26 45 M32 41 L32 45 M38 41 L38 45" stroke="#DCE5EA" strokeWidth="1.2" />
  </>,
  astro: <>
    <path d="M14 62 Q15 46 32 46 Q49 46 50 62 Z" fill="#EDF2F7" />
    <rect x="25" y="49" width="14" height="5" rx="2" fill="#E8843C" />
    <circle cx="32" cy="30" r="23" fill="#F7FAFC" stroke="#CBD5E0" strokeWidth="1.5" />
    <ellipse cx="32" cy="30" rx="17" ry="15" fill="#2B3A55" />
    <ellipse cx="26" cy="25" rx="5" ry="3" fill="#7FC8F8" opacity=".65" transform="rotate(-25 26 25)" />
    <circle cx="40" cy="36" r="1.5" fill="#63E2E8" /><circle cx="44" cy="33" r="1" fill="#63E2E8" />
  </>,
  alien: <>
    <path d="M32 12 C48 12 54 24 51 35 C48 46 38 53 32 54 C26 53 16 46 13 35 C10 24 16 12 32 12 Z" fill="#8DDC8A" />
    <ellipse cx="24" cy="32" rx="5.5" ry="8" fill="#222C28" transform="rotate(24 24 32)" />
    <ellipse cx="40" cy="32" rx="5.5" ry="8" fill="#222C28" transform="rotate(-24 40 32)" />
    <circle cx="22" cy="28" r="1.8" fill="#fff" opacity=".85" /><circle cx="42" cy="28" r="1.8" fill="#fff" opacity=".85" />
    <path d="M29 44 Q32 45.5 35 44" stroke="#4B7A49" strokeWidth="1.6" fill="none" strokeLinecap="round" />
  </>,
  dino: <>
    <polygon points="22,15 25,7 29,14" fill="#5BAE5B" /><polygon points="29,13 33,5 36,13" fill="#5BAE5B" /><polygon points="36,14 40,8 43,16" fill="#5BAE5B" />
    <rect x="14" y="13" width="36" height="40" rx="17" fill="#7AC97A" />
    <ellipse cx="32" cy="42" rx="13" ry="10" fill="#C8ECC4" />
    {eye(24, 27, 3.2)} {eye(40, 27, 3.2)} {cheeks(36, 19, 45)}
    <circle cx="27" cy="38" r="1.4" fill="#3F7540" /><circle cx="37" cy="38" r="1.4" fill="#3F7540" />
    <path d="M26 44 Q32 48 38 44" stroke="#2E5C31" strokeWidth="1.8" fill="none" strokeLinecap="round" />
  </>,
  ghost: <>
    <path d="M14 54 L14 29 C14 17 22 11 32 11 C42 11 50 17 50 29 L50 54 Q45 49 41 53 Q36 48 32 53 Q27 48 23 53 Q19 49 14 54 Z" fill="#FFFDFC" />
    {eye(26, 28, 3.2)} {eye(38, 28, 3.2)} {cheeks(34, 22, 42)}
    <ellipse cx="32" cy="36" rx="2.6" ry="3.2" fill="#4A4258" />
  </>,
  unicorn: <>
    <path d="M15 60 Q10 22 26 17 Q45 13 49 38 L48 60 Z" fill="#FBF7FA" />
    <path d="M40 20 Q50 26 48 45" stroke="#F29BB8" strokeWidth="5" fill="none" strokeLinecap="round" />
    <path d="M42 24 Q50 31 47 48" stroke="#8EC5F5" strokeWidth="4" fill="none" strokeLinecap="round" />
    <polygon points="23,4 29,19 17,19" fill="#F3C45B" /><path d="M20 13 L26 13" stroke="#D49A2A" strokeWidth="1.4" />
    <polygon points="34,21 37,12 42,22" fill="#FBF7FA" />
    <ellipse cx="30" cy="39" rx="12" ry="13" fill="#FBF7FA" />
    <path d="M24 33 Q27 30 30 33" stroke="#5A4652" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    <ellipse cx="30" cy="44" rx="8" ry="5.5" fill="#F7CFDF" />
    <circle cx="27" cy="44" r="1" fill="#B76E87" /><circle cx="33" cy="44" r="1" fill="#B76E87" />
  </>,
  bear: <>
    <circle cx="18" cy="19" r="8.5" fill="#9C6B43" /><circle cx="46" cy="19" r="8.5" fill="#9C6B43" />
    <circle cx="18" cy="19" r="4.5" fill="#D6AC7D" /><circle cx="46" cy="19" r="4.5" fill="#D6AC7D" />
    <circle cx="32" cy="35" r="20" fill="#A8784D" />
    <ellipse cx="32" cy="40" rx="10.5" ry="8.5" fill="#E5C39B" />
    {eye(25, 31)} {eye(39, 31)}
    <ellipse cx="32" cy="38" rx="4" ry="3" fill="#3C281C" />
    <path d="M32 41 L32 44 M28 44 Q32 47 36 44" stroke="#3C281C" strokeWidth="1.5" fill="none" strokeLinecap="round" />
  </>,
  chick: <>
    <circle cx="29" cy="13" r="4" fill="#F5CF4B" /><circle cx="34" cy="12" r="4" fill="#F5CF4B" />
    <circle cx="32" cy="35" r="20" fill="#F9DA5B" />
    <ellipse cx="13" cy="39" rx="4.5" ry="7" fill="#EBC446" /><ellipse cx="51" cy="39" rx="4.5" ry="7" fill="#EBC446" />
    {eye(25, 32, 3)} {eye(39, 32, 3)} {cheeks(38, 20, 44)}
    <polygon points="27,37 37,37 32,43" fill="#F29B38" />
  </>,
  pig: <>
    <polygon points="15,24 15,10 27,18" fill="#F1A7B8" /><polygon points="49,24 49,10 37,18" fill="#F1A7B8" />
    <circle cx="32" cy="35" r="20" fill="#F8BCCB" />
    {eye(24, 30)} {eye(40, 30)} {cheeks(38, 18, 46)}
    <ellipse cx="32" cy="40" rx="8.5" ry="6.5" fill="#EE94AA" />
    <ellipse cx="29" cy="40" rx="1.8" ry="2.6" fill="#B95C74" /><ellipse cx="35" cy="40" rx="1.8" ry="2.6" fill="#B95C74" />
  </>,
  monkey: <>
    <circle cx="13" cy="32" r="7" fill="#8D5B3B" /><circle cx="51" cy="32" r="7" fill="#8D5B3B" />
    <circle cx="32" cy="32" r="20" fill="#9C6A47" />
    <circle cx="25" cy="30" r="11" fill="#EAC69E" /><circle cx="39" cy="30" r="11" fill="#EAC69E" /><ellipse cx="32" cy="41" rx="14" ry="10" fill="#EAC69E" />
    {eye(25, 30, 2.6)} {eye(39, 30, 2.6)}
    <circle cx="29" cy="39" r="1.2" fill="#7A4E2E" /><circle cx="35" cy="39" r="1.2" fill="#7A4E2E" />
    <path d="M25 43 Q32 48 39 43" stroke="#7A4E2E" strokeWidth="1.7" fill="none" strokeLinecap="round" />
  </>,
  tiger: <>
    <circle cx="18" cy="19" r="7.5" fill="#EA8B2D" /><circle cx="46" cy="19" r="7.5" fill="#EA8B2D" />
    <circle cx="32" cy="35" r="20" fill="#F39B38" />
    <path d="M28 16 L29 24 M36 16 L35 24 M32 15 L32 23" stroke="#3B2A20" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M13 28 L19 30 M13 34 L19 34 M51 28 L45 30 M51 34 L45 34" stroke="#3B2A20" strokeWidth="2.2" strokeLinecap="round" />
    <ellipse cx="25" cy="40" rx="7.5" ry="6" fill="#FFF4E4" /><ellipse cx="39" cy="40" rx="7.5" ry="6" fill="#FFF4E4" />
    {eye(25, 31)} {eye(39, 31)}
    <polygon points="29,37 35,37 32,40.5" fill="#E27D90" />
  </>,
  bee: <>
    <ellipse cx="14" cy="34" rx="6" ry="10" fill="#FFFFFF" opacity=".8" transform="rotate(20 14 34)" />
    <ellipse cx="50" cy="34" rx="6" ry="10" fill="#FFFFFF" opacity=".8" transform="rotate(-20 50 34)" />
    <path d="M26 18 Q22 9 18 10 M38 18 Q42 9 46 10" stroke="#3B3228" strokeWidth="2" fill="none" strokeLinecap="round" />
    <circle cx="18" cy="10" r="3" fill="#F5CF4B" /><circle cx="46" cy="10" r="3" fill="#F5CF4B" />
    <circle cx="32" cy="34" r="18" fill="#F7D24D" />
    <path d="M16 44 Q32 49 48 44" stroke="#4A3A2A" strokeWidth="3.5" fill="none" opacity=".18" />
    {eye(25, 31, 3.2)} {eye(39, 31, 3.2)} {cheeks(38, 20, 44)}
    <path d="M28 39 Q32 43 36 39" stroke="#3B2E22" strokeWidth="1.8" fill="none" strokeLinecap="round" />
  </>,
  crab: <>
    <circle cx="12" cy="31" r="6" fill="#E66552" /><circle cx="52" cy="31" r="6" fill="#E66552" />
    <path d="M12 27 L16 21 M52 27 L48 21" stroke="#C94A3A" strokeWidth="2.4" strokeLinecap="round" />
    <ellipse cx="32" cy="38" rx="19" ry="14" fill="#EE725E" />
    <rect x="21" y="16" width="3" height="11" rx="1.5" fill="#C94A3A" /><rect x="40" y="16" width="3" height="11" rx="1.5" fill="#C94A3A" />
    <circle cx="22.5" cy="16" r="6" fill="#FFF7F0" /><circle cx="41.5" cy="16" r="6" fill="#FFF7F0" />
    {eye(22.5, 16, 2.6)} {eye(41.5, 16, 2.6)}
    <path d="M26 41 Q32 46 38 41" stroke="#7A2A20" strokeWidth="1.8" fill="none" strokeLinecap="round" />
  </>,
  octopus: <>
    <circle cx="18" cy="49" r="7" fill="#9B82D9" /><circle cx="28" cy="51" r="7" fill="#9B82D9" /><circle cx="38" cy="51" r="7" fill="#9B82D9" /><circle cx="47" cy="49" r="7" fill="#9B82D9" />
    <path d="M13 38 C13 18 21 12 32 12 C43 12 51 18 51 38 Z" fill="#AC92EA" />
    <ellipse cx="32" cy="38" rx="19" ry="11" fill="#AC92EA" />
    {eye(25, 32, 3.4)} {eye(39, 32, 3.4)} {cheeks(38, 20, 44)}
    <path d="M29 40 Q32 43 35 40" stroke="#4E3975" strokeWidth="1.7" fill="none" strokeLinecap="round" />
    <circle cx="38" cy="20" r="2" fill="#C9B5F7" /><circle cx="43" cy="24" r="1.4" fill="#C9B5F7" />
  </>,
};

export function getAvatarBg(id: string): string {
  return AVATAR_PRESETS.find((preset) => preset.id === id)?.bg ?? '#DDE4EA';
}
