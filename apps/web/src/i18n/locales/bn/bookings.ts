import type { Widen } from '../../types';
import type { bookings as en } from '../en/bookings';

export const bookings: Widen<typeof en> = {
  title: 'আমার বুকিং',
  tabs: {
    label: 'বুকিং',
    customer: 'আমি বুক করেছি',
    provider: 'আমার কাছে বুকিং',
  },
  empty: {
    customer: 'আপনি এখনও কোনো সার্ভিস বুক করেননি।',
    provider: 'এখনও কেউ আপনাকে বুক করেনি।',
  },
  status: {
    requested: 'অপেক্ষায়',
    accepted: 'গ্রহণ করা হয়েছে',
    declined: 'প্রত্যাখ্যাত',
    completed: 'শেষ হয়েছে',
    cancelled: 'বাতিল',
  },
  with: {
    customer: 'সার্ভিস দাতা: {{name}}',
    provider: 'গ্রাহক: {{name}}',
  },
  when: '{{day}} • {{slot}}',
  address: 'ঠিকানা: {{address}}',
  accept: 'গ্রহণ করুন',
  decline: 'প্রত্যাখ্যান করুন',
  complete: 'কাজ শেষ বলুন',
  cancel: 'বুকিং বাতিল করুন',
  cancelTitle: 'এই বুকিং বাতিল করবেন?',
  cancelBody: 'অন্য মানুষটি একটি নোটিশ পাবেন।',
  declineTitle: 'এই বুকিং প্রত্যাখ্যান করবেন?',
  declineBody: 'গ্রাহক একটি নোটিশ পাবেন।',
  message: 'মেসেজ',
  messageLabel: '{{title}} নিয়ে {{name}}-কে মেসেজ করুন',
  rate: {
    title: 'কাজের রেটিং দিন',
    star: '5-এর মধ্যে {{count}} দিন',
    yours: 'আপনার রেটিং: {{count}} / 5',
    theirs: 'গ্রাহকের রেটিং: {{count}} / 5',
    none: 'এখনও রেটিং নেই',
    thanks: 'রেটিং দেওয়ার জন্য ধন্যবাদ।',
  },
  addressLater: 'আপনি গ্রহণ করলে ঠিকানা দেখা যাবে।',
  safe: 'কাজ শুরুর আগে চ্যাটে দাম ঠিক করুন। অচেনা মানুষকে আগে থেকে কখনো টাকা দেবেন না।',
  showMore: 'আরও বুকিং দেখুন',
};
