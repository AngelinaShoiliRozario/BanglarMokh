import type { Widen } from '../../types';
import type { feed as en } from '../en/feed';

export const feed: Widen<typeof en> = {
  tabsLabel: 'ফিডের বিভাগ',
  tabs: { community: 'কমিউনিটি', jobs: 'কাজ', services: 'সেবা' },
  search: 'মানুষ খুঁজুন',
  notifications: 'নোটিফিকেশন',
  notificationsNew: 'নোটিফিকেশন, {{count}}টি নতুন',
  yourProfile: 'আপনার প্রোফাইল',
  portal: '{{name}} একটি আলাদা যাচাই-করা পোর্টাল। এর স্ক্রিনগুলো পরে বানানো হবে।',
  yourStory: 'আপনার স্টোরি',
  addStory: 'স্টোরিতে যোগ করুন',
  storyOf: '{{name}}, স্টোরি',
  storiesLabel: 'স্টোরি',
  composer: 'আপনার মনে কী আছে, {{name}}?',
  composerLabel: 'পোস্ট লিখুন',
  photo: 'ছবি',
  video: 'ভিডিও',
  askHelp: 'সাহায্য চান',
  notice: '<b>পোস্টে দেওয়া অফার যাচাই করা হয় না।</b> যাচাই-করা কাজ ও সেবা আছে আলাদা পোর্টালে।',
  openJobs: 'কাজের পোর্টাল',
  openServices: 'সেবার পোর্টাল',
  empty: 'আপনার ফিড খালি। পোস্ট দেখতে কোনো গ্রুপে যোগ দিন বা বন্ধু যোগ করুন।',
  showMore: 'আরও পোস্ট দেখুন',
  searchPage: {
    title: 'মানুষ খুঁজুন',
    placeholder: 'নাম লিখুন',
    hint: 'কমপক্ষে ২টি অক্ষর লিখুন।',
    none: 'এই নামে কাউকে পাওয়া যায়নি।',
    label: 'নাম দিয়ে খুঁজুন',
  },
};
