/**
 * The words of the staff screen. They are English only, on purpose: the people of the team are trained, the screen is not linked from
 * the app, and it must never be mixed with the texts that workers and companies read.
 */
export const STAFF = {
  title: 'Team screen',
  login: {
    intro: 'For people of our team who check papers. Use your own account and never share it.',
    username: 'Name',
    password: 'Password',
    code: 'Code from the authenticator app',
    codeHint: '6 digits.',
    submit: 'Log in',
    // One sentence for every wrong answer: nobody can learn which part was wrong or which names exist.
    wrong: 'The name, the password or the code is not right.',
    tooMany: 'Too many tries. Wait a little, then try again.',
    network: 'We could not reach the server. Check the connection and try again.',
    server: 'The server had a problem. Try again in a moment.',
    ended: 'Your session ended. Please log in again.',
    idle: 'You were logged out because nothing happened for 15 minutes.',
    fill: 'Write the name, the password and the 6 digits.',
  },
  home: { logout: 'Log out', queue: 'Waiting', log: 'Log', team: 'Team', checker: 'Checker', admin: 'Admin' },
  queue: {
    title: 'Waiting for a decision',
    empty: 'Nothing is waiting.',
    refresh: 'Refresh',
    open: 'Open',
    sent: 'Sent {{when}}',
  },
  item: {
    back: 'Back to the list',
    status: 'Status',
    sent: 'Sent',
    lastDigits: 'Last 3 of the number',
    papers: 'Papers in the box',
    permitEnds: 'ends {{day}}',
    noEnd: 'no end day',
    photos: 'Photos',
    noPhotos: 'No photo (it may be deleted already).',
    show: 'Show photo',
    hide: 'Hide photo',
    shown: 'The photo has your name and today\'s date on it. Every look is written in the log. Do not take pictures of it.',
    accessCode: 'Registry access code',
    accessCodeNote: 'Use it on the official site only. It is deleted after your decision.',
    decision: 'Your decision',
    approve: 'Approve',
    refuse: 'Refuse',
    reinstate: 'Open the page again',
    keep: 'Keep it suspended',
    day: 'Last day on the paper',
    dayHint: 'Read it from the paper, not from what the person typed.',
    reason: 'Reason (the person reads this)',
    reasonHint: 'Say what to fix, in simple words.',
    save: 'Save the decision',
    saved: 'Saved.',
    taken: 'Someone already decided this one. Go back to the list.',
    revoke: 'Take this back',
    revokeTitle: 'Take this back?',
    revokeBody: 'The tick goes at once. For a person the account is blocked too. The note stays for the team only.',
    revokeNote: 'Why (the team reads this)',
    revokeYes: 'Take it back',
    revoked: 'Taken back.',
    errors: { day: 'Write the last day of the paper.', reason: 'Write a reason (at least 3 letters).', revoke: 'Write why (at least 5 letters).' },
  },
  log: { title: 'What the team did', empty: 'The log is empty.', open: 'Open the item' },
  team: { title: 'Accounts', note: 'Look at this list every month. Turn off any account that is not needed (on the server: npm run staff:disable).', never: 'never', off: 'Turned off' },
  what: {
    id: 'ID check',
    work_ready: 'Work-ready check',
    nipc: 'Company tax number (NIPC)',
    registry: 'Commercial registry',
    tax: 'No tax debt paper',
    social_security: 'No Social Security debt paper',
    contact_person: 'Owner or manager ID',
    licence: 'Agency licence',
    suspension: 'Suspended page (fee reports)',
  } as Record<string, string>,
  warning: {
    same_number_elsewhere: 'The same number is on another account.',
    papers_missing: 'Some papers of the Work-ready list are missing.',
    fee_reports: 'Workers reported that this agency asked for money.',
  } as Record<string, string>,
  file: {
    selfie: 'Selfie',
    id_paper: 'Photo of the ID paper',
    permit: 'Residence permit',
    tax: 'Tax paper',
    social_security: 'Social Security paper',
  } as Record<string, string>,
  /** What is written beside the "reference" of an item. It depends on what is checked. */
  reference: {
    id: 'Paper shown',
    nipc: 'NIPC on the company page (compare with the official list)',
    licence: 'Licence number (compare with the official list)',
    tax: 'Last day that the company wrote',
    social_security: 'Last day that the company wrote',
    suspension: 'Open fee reports',
  } as Record<string, string>,
  action: {
    login: 'Logged in',
    logout: 'Logged out',
    open: 'Opened an item',
    view_file: 'Looked at a photo',
    approve: 'Approved',
    reject: 'Refused',
    revoke: 'Took back',
    reinstate: 'Opened a page again',
    keep_suspended: 'Kept a page suspended',
  } as Record<string, string>,
  subject: { verification: 'person check', company_check: 'company check', suspension: 'suspended page', staff: 'team account' } as Record<string, string>,
} as const;

/** "Sent {{when}}" and similar: a tiny helper, because these texts are not translated. */
export const fill = (text: string, values: Record<string, string>): string => text.replace(/\{\{(\w+)\}\}/g, (_m, key: string) => values[key] ?? '');

export const label = (table: Record<string, string>, key: string): string => table[key] ?? key;

/** A day and a time in a fixed, plain form for the team ("10 Dec 2026, 14:05"). */
export function stamp(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
}

export function dayOnly(day: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day.slice(0, 10)}T00:00:00.000Z`));
}
