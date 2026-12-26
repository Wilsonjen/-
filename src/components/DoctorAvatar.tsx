import { useState } from 'react';
import { DOCTOR_PORTRAITS } from '../lib/clinicAssets';

interface DoctorAvatarProps {
  doctorId: string;
  name: string;
  monogram: string;
  size?: 'sm' | 'md' | 'lg';
}

export function DoctorAvatar({
  doctorId,
  name,
  monogram,
  size = 'md',
}: DoctorAvatarProps) {
  const [failed, setFailed] = useState(false);
  const src = DOCTOR_PORTRAITS[doctorId];

  const sizeClass =
    size === 'sm'
      ? 'w-11 h-11 text-sm'
      : size === 'lg'
        ? 'w-20 h-20 text-xl'
        : 'w-14 h-14 text-base';

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={`${name}醫師照片`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-lg object-cover object-top border border-slate-200 bg-slate-100 shrink-0`}
      />
    );
  }

  return (
    <div
      aria-label={`${name}醫師`}
      className={`${sizeClass} rounded-lg border border-slate-200 bg-slate-100 text-slate-700 font-semibold flex items-center justify-center shrink-0 select-none`}
    >
      {monogram}
    </div>
  );
}
