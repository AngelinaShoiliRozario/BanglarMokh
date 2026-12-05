import type { Widen } from '../../types';
import type { shell as en } from '../en/shell';

export const shell: Widen<typeof en> = {
  nav: {
    main: 'মূল মেনু',
    home: 'হোম',
    jobs: 'চাকরি',
    services: 'সার্ভিস',
    chat: 'চ্যাট',
    profile: 'সিভি/প্রোফাইল',
    chatUnread: 'চ্যাট, {{count}}টি না-পড়া',
    jobsNew: 'চাকরি, নতুন কিছু আছে',
    servicesNew: 'সার্ভিস, নতুন কিছু আছে',
  },
  header: {
    home: 'হোম স্ক্রিনে যান',
    location: 'লিসবন ও সারা পর্তুগাল',
    language: 'ভাষা বদলে {{name}} করুন',
    notifications: 'নোটিফিকেশন',
    notificationsNew: 'নোটিফিকেশন, {{count}}টি নতুন',
    messages: 'মেসেজ',
    messagesNew: 'মেসেজ, {{count}}টি না-পড়া',
    markAll: 'সব পড়া হয়েছে',
    seeAll: 'সব নোটিফিকেশন দেখুন',
    none: 'এখনও কোনো খবর নেই।',
  },
  mode: {
    label: 'মোড:',
    group: 'একটি মোড বাছুন',
    worker: 'কর্মী / ব্যবহারকারী',
    company: 'কোম্পানি / এজেন্সি',
  },
  notFound: {
    title: 'পাতাটি পাওয়া যায়নি',
    body: 'এই পাতাটি নেই অথবা সরিয়ে নেওয়া হয়েছে।',
    home: 'হোম স্ক্রিনে যান',
  },
  boundary: {
    title: 'কিছু একটা ভুল হয়েছে',
    body: 'এই স্ক্রিনটি খোলা যায়নি। আপনার তথ্য নিরাপদ আছে। আবার চেষ্টা করুন।',
    reload: 'আবার লোড করুন',
  },
};
