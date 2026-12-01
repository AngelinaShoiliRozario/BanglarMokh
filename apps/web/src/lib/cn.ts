import clsx, { type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/** Tailwind-merge needs to know our own size names, so "rounded-card" and "rounded-full" can replace each other. */
const merge = extendTailwindMerge({
  extend: {
    classGroups: {
      rounded: [{ rounded: ['chip', 'card', 'sheet'] }],
      shadow: [{ shadow: ['pop', 'float'] }],
    },
  },
});

/**
 * Joins class names, skips the false ones, and lets the LAST class win when two classes
 * set the same thing: cn('h-10 px-4', 'h-[34px]') gives 'px-4 h-[34px]'.
 */
export function cn(...inputs: ClassValue[]): string {
  return merge(clsx(inputs));
}
