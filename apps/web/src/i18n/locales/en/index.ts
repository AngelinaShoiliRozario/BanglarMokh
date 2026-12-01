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

/** English is the source of truth. Bangla and Portuguese must have exactly the same keys (checked by the compiler). */
export const en = { common, auth, shell, feed, post, groups, chats, friends, notifications, profile, report, stories, calls };
