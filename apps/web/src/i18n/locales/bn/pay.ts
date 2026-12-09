import type { Widen } from '../../types';
import type { pay as en } from '../en/pay';

export const pay: Widen<typeof en> = {
  tag: 'শিগগিরই আসছে',
  items: {
    boost: { title: 'ফিচার্ড জব বুস্ট', body: 'চাকরি তালিকার উপরে দেখানোর সুবিধা শিগগিরই আসছে।' },
  },
  soon: 'পেমেন্ট এখনও চালু হয়নি। কোনো টাকা কাটা হয়নি এবং আপনার অ্যাকাউন্টে কিছু বদলায়নি।',
  button: 'পে করুন {{price}}',
  safe: 'আমরা কখনো চ্যাট বা পোস্টে আপনার কার্ড নম্বর, ব্যাংক পিন বা MB WAY কোড চাইব না।',
};
