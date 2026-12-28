import { useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { APP_TITLE } from '../types/attendance';
import appIconImg from '../assets/images/mcgi_kt_icon_1798420307543.jpg';

export const APP_ICON_PATH = appIconImg;

interface AppIconProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AppIconProps['size']>, string> = {
  sm: 'h-8 w-8 rounded-lg',
  md: 'h-10 w-10 rounded-xl',
  lg: 'h-14 w-14 rounded-2xl',
  xl: 'h-20 w-20 rounded-2xl',
};

export function AppIcon({ size = 'md', className = '' }: AppIconProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center bg-gradient-to-br from-[#1B437A] to-[#0F2A52] text-[#F5B82E] shadow-sm ring-1 ring-white/15 ${SIZE_CLASSES[size]} ${className}`}
        role="img"
        aria-label={APP_TITLE}
      >
        <ClipboardCheck className={size === 'sm' ? 'h-4 w-4' : size === 'xl' ? 'h-10 w-10' : 'h-6 w-6'} />
      </div>
    );
  }

  return (
    <img
      src={APP_ICON_PATH}
      alt={APP_TITLE}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`shrink-0 object-cover shadow-sm ring-1 ring-black/10 ${SIZE_CLASSES[size]} ${className}`}
    />
  );
}
