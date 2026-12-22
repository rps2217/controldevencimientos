import React from 'react';

interface AppBrandIconProps {
  className?: string;
}

export const AppBrandIcon: React.FC<AppBrandIconProps> = ({ className = 'w-7 h-7' }) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="appBrandBgBase" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#090F1D" />
          <stop offset="55%" stopColor="#0F172A" />
          <stop offset="100%" stopColor="#16233B" />
        </linearGradient>
        <linearGradient id="appBrandBackCard" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="55%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
        <linearGradient id="appBrandFrontCard" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
        <linearGradient id="appBrandSeal" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
      </defs>

      <rect x="0" y="0" width="512" height="512" rx="116" fill="url(#appBrandBgBase)" />
      <rect x="162" y="90" width="256" height="256" rx="58" fill="url(#appBrandBackCard)" />
      <rect x="94" y="158" width="262" height="262" rx="60" fill="url(#appBrandFrontCard)" />
      <rect x="175" y="182" width="100" height="14" rx="7" fill="#CBD5E1" />
      <g transform="translate(225, 306)">
        <circle cx="0" cy="0" r="68" fill="url(#appBrandSeal)" />
        <path
          d="M -28 3 L -8 23 L 32 -20"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="24"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
};
