import { useId } from 'react';
import type { PlanTier } from '@/src/config/plans';

interface TierBadgeIconProps {
  tier: PlanTier;
  className?: string;
}

export function TierBadgeIcon({ tier, className = 'w-4 h-4' }: TierBadgeIconProps) {
  const uid = useId().replace(/:/g, '');
  const creatorGradId = `forbiz-tier-creator-${uid}`;
  const picGradId = `forbiz-tier-pic-${uid}`;
  const agencyGradId = `forbiz-tier-agency-${uid}`;

  if (tier === 'agency') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id={agencyGradId}
            x1="4"
            y1="2.2"
            x2="20"
            y2="21.8"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#FDE68A" />
            <stop offset="45%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
        </defs>
        <path
          d="M12 2.2L20 5.3V11.4C20 16.4 16.6 20.1 12 21.8C7.4 20.1 4 16.4 4 11.4V5.3L12 2.2Z"
          fill={`url(#${agencyGradId})`}
          stroke="#92400E"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
        <path
          d="M12 3.8L18.5 6.3V11.3C18.5 15.5 15.6 18.7 12 20.2C8.4 18.7 5.5 15.5 5.5 11.3V6.3L12 3.8Z"
          stroke="rgba(255, 255, 255, 0.48)"
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
        <path
          d="M12 7.3L16.4 11.2L12 16.9L7.6 11.2L12 7.3Z"
          fill="#0F172A"
          stroke="#0F172A"
          strokeWidth="0.6"
          strokeLinejoin="round"
        />
        <path
          d="M7.8 11.2H16.2M10.1 11.2L12 7.4L13.9 11.2L12 16.8L10.1 11.2Z"
          stroke="#FBBF24"
          strokeWidth="0.6"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (tier === 'creator') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id={creatorGradId}
            x1="3.5"
            y1="3.5"
            x2="20.5"
            y2="20.5"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#019FFD" />
            <stop offset="100%" stopColor="#0052D6" />
          </linearGradient>
        </defs>
        <rect
          x="4"
          y="4"
          width="16"
          height="16"
          rx="3.2"
          fill={`url(#${creatorGradId})`}
        />
        <rect
          x="4"
          y="4"
          width="16"
          height="16"
          rx="3.2"
          transform="rotate(45 12 12)"
          fill={`url(#${creatorGradId})`}
        />
        <circle
          cx="12"
          cy="12"
          r="7.4"
          stroke="rgba(255, 255, 255, 0.25)"
          strokeWidth="0.75"
        />
        <path
          d="M8.5 12.3L10.9 14.7L15.7 9.6"
          stroke="#FFFFFF"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (tier === 'pic') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id={picGradId}
            x1="3.5"
            y1="2.5"
            x2="20.5"
            y2="21.5"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#047857" />
          </linearGradient>
        </defs>
        <path
          d="M11.1 2.7C11.66 2.38 12.34 2.38 12.9 2.7L19.1 6.28C19.66 6.6 20 7.19 20 7.84V16.16C20 16.81 19.66 17.4 19.1 17.72L12.9 21.3C12.34 21.62 11.66 21.62 11.1 21.3L4.9 17.72C4.34 17.4 4 16.81 4 16.16V7.84C4 7.19 4.34 6.6 4.9 6.28L11.1 2.7Z"
          fill={`url(#${picGradId})`}
        />
        <path
          d="M12 8.2V15.8M8.2 12H15.8"
          stroke="#FFFFFF"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="9.25"
        fill="#F1F5F9"
        stroke="#94A3B8"
        strokeWidth="1.25"
      />
      <circle cx="12" cy="12" r="3.2" fill="#64748B" />
    </svg>
  );
}
