import { useState } from 'react';

interface UserAvatarProps {
  name: string;
  photoURL?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function UserAvatar({ name, photoURL, size = 'md' }: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'F';

  const sizeClass =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
        ? 'w-14 h-14 text-lg'
        : 'w-10 h-10 text-sm';

  if (photoURL && !imgFailed) {
    return (
      <img
        src={photoURL}
        alt={`Foto profil ${name}`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover border border-slate-200 shrink-0 bg-slate-100`}
      />
    );
  }

  return (
    <div
      aria-label={`Inisial ${name}`}
      className={`${sizeClass} rounded-full bg-brand-100 text-brand-900 font-semibold flex items-center justify-center border border-brand-200 shrink-0`}
    >
      {initials}
    </div>
  );
}
