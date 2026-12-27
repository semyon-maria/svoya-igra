import type { ReactNode } from 'react';
import { isPresetAvatar } from '../../shared/avatars';
import { AVATAR_ART, getAvatarBg } from './AvatarArt';

interface AvatarViewProps {
  avatar?: string;
  name: string;
  size?: number;
  fallback?: ReactNode;
  className?: string;
}

export function AvatarView({ avatar, name, size, fallback, className = '' }: AvatarViewProps) {
  const style = size ? { width: size, height: size } : undefined;
  if (avatar && avatar.startsWith('data:image/')) {
    return <img src={avatar} alt="" aria-hidden="true" style={style} className={`avatar-view-img ${className}`} draggable={false} />;
  }
  if (avatar && isPresetAvatar(avatar) && AVATAR_ART[avatar]) {
    return <svg viewBox="0 0 64 64" width={size ?? '100%'} height={size ?? '100%'} style={style} className={`avatar-view-svg ${className}`} aria-hidden="true">
      <rect width="64" height="64" fill={getAvatarBg(avatar)} />
      <circle cx="32" cy="32" r="27" fill="rgba(255, 255, 255, .24)" />
      {AVATAR_ART[avatar]}
    </svg>;
  }
  return <span className={`avatar-view-fallback ${className}`} style={style} aria-hidden="true">{fallback ?? (name.trim().slice(0, 1).toLocaleUpperCase('ru-RU') || 'И')}</span>;
}
