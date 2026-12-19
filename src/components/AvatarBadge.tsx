import React from 'react';

interface AvatarBadgeProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'brand' | 'teal';
}

export const AvatarBadge: React.FC<AvatarBadgeProps> = ({ name, size = 'md', tone = 'brand' }) => {
  const initials = (name || 'U')
    .split(' ')
    .filter(Boolean)
    .map((word) => word[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const sizeClass = size === 'sm' ? 'sm' : size === 'lg' ? 'lg' : '';
  const toneClass = tone === 'teal' ? 'teal' : '';

  return (
    <span className={`ss-avatar ${sizeClass} ${toneClass}`} aria-hidden="true">
      {initials}
    </span>
  );
};
