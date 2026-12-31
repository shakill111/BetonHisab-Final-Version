import React from 'react';
import { Check } from 'lucide-react';

export const NO_SPINNER_INPUT_CLASS =
  '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';

export function hasFilledValue(value: string | number | null | undefined): boolean {
  if (value === null || value === undefined) return false;
  return String(value).trim().length > 0;
}

interface FilledCheckBadgeProps {
  positionClass?: string;
}

export const FilledCheckBadge: React.FC<FilledCheckBadgeProps> = ({
  positionClass = 'top-1/2 -translate-y-1/2 right-2.5',
}) => (
  <span
    className={`pointer-events-none absolute ${positionClass} flex h-4 w-4 items-center justify-center rounded-full bg-[#7CE600] dark:bg-[#B8FF35] text-[#0C0E12] border border-[#67C500] dark:border-[#9BE01C]`}
    aria-hidden="true"
  >
    <Check className="h-2.5 w-2.5 stroke-[3]" />
  </span>
);
