import type { Widen } from '../../types';
import type { shell as en } from '../en/shell';

export const shell: Widen<typeof en> = {
  nav: {
    main: 'মূল মেনু',
    home: 'হোম',
    community: 'কমিউনিটি',
    communityNew: 'কমিউনিটি, নতুন বন্ধুর অনুরোধ আছে',
    chat: 'চ্যাট',
    chatUnread: 'চ্যাট, {{count}}টি না-পড়া',
    jobs: 'চাকরি',
    jobsNew: 'চাকরি, নতুন কিছু আছে',
    services: 'সার্ভিস',
    servicesNew: 'সার্ভিস, নতুন কিছু আছে',
  },
  header: {
    home: 'হোম স্ক্রিনে যান',
    notifications: 'নোটিফিকেশন',
    notificationsNew: 'নোটিফিকেশন, {{count}}টি নতুন',
    profile: 'আপনার প্রোফাইল',
    search: 'খুঁজুন',
  },
  mode: {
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
