/**
 * The product name lives here and in ONE place only.
 * If the name ever changes, change it here (and in index.html / package names).
 */
export const brand = {
  /** Shown in the header and in sentences. */
  name: 'banglarmokh',
  /** The name in Bangla script. */
  nameBn: 'বাংলার মুখ',
  /** The wordmark in the logo: "Banglar" in green and "Mokh" in red. Shown in the header next to the small logo. */
  wordmark: ['Banglar', 'Mokh'] as const,
  /** Example address used as a placeholder in the story "add a link" form. Never a real site. */
  exampleLink: 'https://banglarmokh.example/groups/learn-portuguese',
  /** Name used for system messages (moderation notices). */
  moderators: 'banglarmokh moderators',
} as const;
