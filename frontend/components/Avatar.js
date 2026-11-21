'use client';

import { initials } from '@/lib/utils';

/**
 * Soft, theme-aware tints. A person always gets the same one (derived from their
 * id or name), so a list scans as distinct people without any image requests.
 */
const TINTS = [
  'bg-accent-soft text-ink',
  'bg-ok-soft text-ok',
  'bg-warn-soft text-warn',
  'bg-danger-soft text-danger',
  'bg-surface-3 text-ink-2',
];

function tintFor(seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

/**
 * A person's monogram avatar.
 *
 * Deliberately initials, not stock photography: faces that do not match the
 * record (name, age, gender) read as fake data, a third-party image host is a
 * point of failure and a privacy leak for a medical UI, and initials render
 * instantly with no layout shift.
 */
export default function Avatar({ id, name = '', size = 32, radius, className = '' }) {
  const corner = radius ?? (size >= 56 ? 12 : 999);
  return (
    <span
      className={`avatar select-none font-semibold ${tintFor(String(id || name))} ${className}`}
      style={{ width: size, height: size, borderRadius: corner }}
      aria-hidden
    >
      <span style={{ fontSize: Math.max(10, Math.round(size * 0.36)) }}>{initials(name)}</span>
    </span>
  );
}
