import type { Widen } from '../../types';
import type { en } from '../en';
import { auth } from './auth';
import { calls } from './calls';
import { chats } from './chats';
import { common } from './common';
import { feed } from './feed';
import { friends } from './friends';
import { groups } from './groups';
import { notifications } from './notifications';
import { post } from './post';
import { profile } from './profile';
import { report } from './report';
import { shell } from './shell';
import { stories } from './stories';

export const pt: Widen<typeof en> = { common, auth, shell, feed, post, groups, chats, friends, notifications, profile, report, stories, calls };
