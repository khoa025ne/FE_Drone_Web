/**
 * Tommy V2 Yellow-Helmet Robot Avatar.
 * White robot head, deep navy visor, mint-green eyes, yellow safety helmet with "T" badge.
 * Always aspect-square, flex-none, object-contain (never inherits parent layout scale).
 */

import React from 'react'

export type TommyAvatarSize = 'message' | 'header' | 'launcher'

const SIZE_CLASSES: Record<TommyAvatarSize, string> = {
  message: 'h-8 w-8',
  header: 'h-10 w-10',
  launcher: 'h-14 w-14',
}

interface TommyAvatarProps {
  size?: TommyAvatarSize
  className?: string
  decorative?: boolean
}

export function TommyAvatar({ size = 'header', className = '', decorative = true }: TommyAvatarProps) {
  return (
    <span
      aria-hidden={decorative ? 'true' : undefined}
      className={`inline-flex aspect-square flex-none items-center justify-center overflow-hidden rounded-full select-none ${SIZE_CLASSES[size]} ${className}`}
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full object-contain"
        role={decorative ? undefined : 'img'}
        aria-label={decorative ? undefined : 'Tommy AI'}
      >
        {/* Subtle warm ivory disc backing */}
        <circle cx="32" cy="32" r="31" fill="#F7F4EF" stroke="#E2D9CC" strokeWidth="1.5" />
        {/* Robot ears */}
        <rect x="9" y="30" width="5" height="11" rx="2.5" fill="#CBD5E1" stroke="#334155" strokeWidth="1.5" />
        <rect x="50" y="30" width="5" height="11" rx="2.5" fill="#CBD5E1" stroke="#334155" strokeWidth="1.5" />
        {/* White robot head */}
        <rect x="13" y="22" width="38" height="31" rx="12" fill="#FFFFFF" stroke="#1E293B" strokeWidth="2" />
        {/* Deep navy visor face */}
        <rect x="18" y="28" width="28" height="18" rx="7" fill="#0F1B2D" />
        {/* Mint-green eyes */}
        <circle cx="26.5" cy="36.5" r="3.4" fill="#6EE7B7" />
        <circle cx="37.5" cy="36.5" r="3.4" fill="#6EE7B7" />
        <circle cx="27.6" cy="35.3" r="1.1" fill="#ECFDF5" />
        <circle cx="38.6" cy="35.3" r="1.1" fill="#ECFDF5" />
        {/* Subtle friendly smile arc */}
        <path d="M28.5 42.2C30.4 43.7 33.6 43.7 35.5 42.2" stroke="#6EE7B7" strokeWidth="1.6" strokeLinecap="round" />
        {/* Yellow construction hard hat dome */}
        <path
          d="M12 26C12 14.5 20.8 7 32 7C43.2 7 52 14.5 52 26H12Z"
          fill="#FACC15"
          stroke="#A16207"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Helmet center ridge */}
        <path d="M26 8.5C28 7.5 36 7.5 38 8.5L36.5 24H27.5L26 8.5Z" fill="#FEF08A" opacity="0.6" />
        {/* Helmet brim */}
        <rect x="9.5" y="23.5" width="45" height="4.8" rx="2.4" fill="#EAB308" stroke="#A16207" strokeWidth="1.5" />
        {/* Bold "T" emblem on helmet front */}
        <path
          d="M27.5 13.5H36.5V16H33.3V21.8H30.7V16H27.5V13.5Z"
          fill="#1E293B"
        />
      </svg>
    </span>
  )
}
