import { auth } from './auth';
import { bookings } from './bookings';
import { calls } from './calls';
import { chats } from './chats';
import { common } from './common';
import { company } from './company';
import { cv } from './cv';
import { feed } from './feed';
import { friends } from './friends';
import { groups } from './groups';
import { jobs } from './jobs';
import { notifications } from './notifications';
import { pay } from './pay';
import { post } from './post';
import { profile } from './profile';
import { report } from './report';
import { services } from './services';
import { shell } from './shell';
import { stories } from './stories';

/** English is the source of truth. Bangla and Portuguese must have exactly the same keys (checked by the compiler). */
export const en = { common, auth, shell, feed, post, groups, chats, friends, notifications, profile, report, stories, calls, bookings, company, cv, jobs, pay, services };
