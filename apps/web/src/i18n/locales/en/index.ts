import { auth } from './auth';
import { bookings } from './bookings';
import { calls } from './calls';
import { checks } from './checks';
import { chats } from './chats';
import { common } from './common';
import { community } from './community';
import { company } from './company';
import { companyTrust } from './companyTrust';
import { feed } from './feed';
import { friends } from './friends';
import { groups } from './groups';
import { jobs } from './jobs';
import { notifications } from './notifications';
import { papers } from './papers';
import { pay } from './pay';
import { post } from './post';
import { profile } from './profile';
import { report } from './report';
import { safety } from './safety';
import { search } from './search';
import { services } from './services';
import { shell } from './shell';
import { stories } from './stories';
import { work } from './work';

/** English is the source of truth. Bangla and Portuguese must have exactly the same keys (checked by the compiler). */
export const en = { common, auth, shell, community, feed, post, groups, chats, friends, notifications, profile, report, stories, calls, bookings, company, jobs, pay, safety, search, services, work, checks, papers, companyTrust };
