import type { Widen } from '../../types';
import type { community as en } from '../en/community';

export const community: Widen<typeof en> = {
  switchLabel: 'বন্ধু বা গ্রুপ',
  friendsNew_one: 'বন্ধু, {{count}}টি নতুন অনুরোধ',
  friendsNew_other: 'বন্ধু, {{count}}টি নতুন অনুরোধ',
};
