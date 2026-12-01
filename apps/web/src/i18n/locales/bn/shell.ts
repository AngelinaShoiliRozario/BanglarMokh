import type { Widen } from '../../types';
import type { shell as en } from '../en/shell';

export const shell: Widen<typeof en> = {
  nav: {
    main: 'মূল মেনু',
    home: 'হোম',
    groups: 'গ্রুপ',
    post: 'পোস্ট',
    addPost: 'পোস্ট যোগ করুন',
    chats: 'চ্যাট',
    chatsUnread: 'চ্যাট, {{count}}টি না-পড়া',
    friends: 'বন্ধু',
    friendsNew: 'বন্ধু, নতুন অনুরোধ আছে',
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
