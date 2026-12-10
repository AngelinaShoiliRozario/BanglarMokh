import { lazy, Suspense, type ComponentType } from 'react';
import { Navigate, Route, Routes, useSearchParams } from 'react-router';
import { HomeLayout, MainLayout } from '@/components/layout/MainLayout';
import { PublicOnly, RequireAuth, RequireProfile } from '@/components/layout/guards';
import { Loading } from '@/components/ui/States';
import { paths } from '@/lib/paths';
import { Login } from '@/screens/auth/Login';
import { ProfileSetup } from '@/screens/auth/ProfileSetup';
import { Verify } from '@/screens/auth/Verify';
import { Welcome } from '@/screens/auth/Welcome';
import { NotFound } from '@/screens/NotFound';

/** Loads a screen only when it is first opened, so the first page stays small and fast. */
function screen<K extends string>(loader: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(() => loader().then((m) => ({ default: m[name] })));
}

const Feed = screen(() => import('@/screens/feed/Feed'), 'Feed');
const Search = screen(() => import('@/screens/search/Search'), 'Search');
const CreatePost = screen(() => import('@/screens/post/CreatePost'), 'CreatePost');
const PostDetail = screen(() => import('@/screens/post/PostDetail'), 'PostDetail');
const VideoPlayer = screen(() => import('@/screens/post/VideoPlayer'), 'VideoPlayer');
const Jobs = screen(() => import('@/screens/jobs/Jobs'), 'Jobs');
const Services = screen(() => import('@/screens/services/Services'), 'Services');
const Bookings = screen(() => import('@/screens/bookings/Bookings'), 'Bookings');
const Company = screen(() => import('@/screens/company/Company'), 'Company');
const Community = screen(() => import('@/screens/community/Community'), 'Community');
const GroupPage = screen(() => import('@/screens/groups/GroupPage'), 'GroupPage');
const Chats = screen(() => import('@/screens/chats/Chats'), 'Chats');
const Chat = screen(() => import('@/screens/chats/Chat'), 'Chat');
const NewGroup = screen(() => import('@/screens/chats/NewGroup'), 'NewGroup');
const GroupInfo = screen(() => import('@/screens/chats/GroupInfo'), 'GroupInfo');
const Notifications = screen(() => import('@/screens/notifications/Notifications'), 'Notifications');
const Profile = screen(() => import('@/screens/profile/Profile'), 'Profile');
const MyProfile = screen(() => import('@/screens/profile/Profile'), 'MyProfile');
const EditProfile = screen(() => import('@/screens/profile/EditProfile'), 'EditProfile');
const Settings = screen(() => import('@/screens/profile/Settings'), 'Settings');
const MyChecks = screen(() => import('@/screens/trust/MyChecks'), 'MyChecks');
const MyPapers = screen(() => import('@/screens/trust/MyPapers'), 'MyPapers');
const CompanyChecks = screen(() => import('@/screens/trust/CompanyChecks'), 'CompanyChecks');
const CompanyPapers = screen(() => import('@/screens/trust/CompanyPapers'), 'CompanyPapers');
const CompanyPage = screen(() => import('@/screens/trust/CompanyPage'), 'CompanyPage');
const ReferencePage = screen(() => import('@/screens/trust/ReferencePage'), 'ReferencePage');
const StaffScreen = screen(() => import('@/screens/staff/StaffScreen'), 'StaffScreen');
const CvPage = screen(() => import('@/screens/cv/CvPage'), 'CvPage');
const PublicCv = screen(() => import('@/screens/cv/PublicCv'), 'PublicCv');
const TrustPage = screen(() => import('@/screens/cv/TrustPage'), 'TrustPage');
const Report = screen(() => import('@/screens/report/Report'), 'Report');
const Safety = screen(() => import('@/screens/safety/Safety'), 'Safety');
const CreateStory = screen(() => import('@/screens/stories/CreateStory'), 'CreateStory');
const StoryViewer = screen(() => import('@/screens/stories/StoryViewer'), 'StoryViewer');
const IncomingCall = screen(() => import('@/screens/calls/IncomingCall'), 'IncomingCall');
const VoiceCall = screen(() => import('@/screens/calls/VoiceCall'), 'VoiceCall');
const VideoCall = screen(() => import('@/screens/calls/VideoCall'), 'VideoCall');
const GroupCall = screen(() => import('@/screens/calls/GroupCall'), 'GroupCall');

/**
 * The old addresses /friends and /groups still work (old links, bookmarks and notifications): they open that side of
 * Community and keep the rest of the address (for example ?tab=suggestions). The target is fixed, so nothing in the
 * address can send a person to another website.
 */
function ToCommunity({ view }: { view: 'friends' | 'groups' }) {
  const [params] = useSearchParams();
  const next = new URLSearchParams(params);
  next.set('view', view);
  return <Navigate to={{ pathname: paths.community, search: `?${next.toString()}` }} replace />;
}

export function AppRoutes() {
  return (
    <Suspense fallback={<Loading className="bg-page" />}>
      <Routes>
        <Route element={<PublicOnly />}>
          <Route path="/welcome" element={<Welcome />} />
          <Route path="/login" element={<Login />} />
          <Route path="/verify" element={<Verify />} />
        </Route>

        <Route element={<RequireAuth />}>
          <Route path="/setup" element={<ProfileSetup />} />
          <Route element={<RequireProfile />}>
            <Route element={<MainLayout />}>
              {/* The feed, Jobs and Services share one thin header row (logo, search, bell, photo); the one bottom bar leads to each of them */}
              <Route element={<HomeLayout />}>
                <Route index element={<Feed />} />
                <Route path="/jobs" element={<Jobs />} />
                <Route path="/services" element={<Services />} />
                <Route path="/company" element={<Company />} />
              </Route>
              {/* Friends and Groups together */}
              <Route path="/community" element={<Community />} />
              <Route path="/chats" element={<Chats />} />
            </Route>
            <Route path="/friends" element={<ToCommunity view="friends" />} />
            <Route path="/groups" element={<ToCommunity view="groups" />} />
            {/* Your own profile opens from the round photo at the top of the home screen, like the design: no bottom bar */}
            <Route path="/profile" element={<MyProfile />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/bookings" element={<Bookings />} />
            <Route path="/profile/edit" element={<EditProfile />} />
            {/* My checks and my papers. Both answer "not open yet" while their switch is off, and nothing links to them then. */}
            <Route path="/profile/verify" element={<MyChecks />} />
            <Route path="/profile/documents" element={<MyPapers />} />
            {/* The company side: its checks, the papers workers allowed, and the page a worker sees. Each answers "not open yet" while its switch is off. */}
            <Route path="/company/checks" element={<CompanyChecks />} />
            <Route path="/company/papers" element={<CompanyPapers />} />
            <Route path="/companies/:id" element={<CompanyPage />} />
            {/* My CV (made from the profile), with the PDF button and the private links */}
            <Route path="/cv" element={<CvPage />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/u/:id" element={<Profile />} />
            <Route path="/report" element={<Report />} />
            {/* The short page behind "Learn more" in the safety line on Home */}
            <Route path="/safety" element={<Safety />} />
            <Route path="/groups/:id" element={<GroupPage />} />
            <Route path="/search" element={<Search />} />
            <Route path="/post/new" element={<CreatePost />} />
            <Route path="/post/:id" element={<PostDetail />} />
            <Route path="/video/:id" element={<VideoPlayer />} />
            {/* "new" must be listed so it is never read as a chat id */}
            <Route path="/chats/new" element={<NewGroup />} />
            <Route path="/chats/:id" element={<Chat />} />
            <Route path="/chats/:id/info" element={<GroupInfo />} />
            <Route path="/story/new" element={<CreateStory />} />
            <Route path="/stories/:userId" element={<StoryViewer />} />
            {/* Calling is a preview for now (no camera, no microphone, nothing is sent). */}
            <Route path="/call/incoming/:userId" element={<IncomingCall />} />
            <Route path="/call/voice/:userId" element={<VoiceCall />} />
            <Route path="/call/video/:userId" element={<VideoCall />} />
            <Route path="/call/group/:chatId" element={<GroupCall />} />
          </Route>
        </Route>

        {/* Three pages that open WITHOUT login, for a person who does not have the app: a private CV link, the page behind a CV's QR code, and the page where a former boss confirms a job */}
        <Route path="/c/:token" element={<PublicCv />} />
        <Route path="/v/:code" element={<TrustPage />} />
        <Route path="/r/:token" element={<ReferencePage />} />
        {/* The screen of the people who check papers. Not linked from anywhere: the team types the address. It has its own login, so it sits outside the login of a person. */}
        <Route path="/staff" element={<StaffScreen />} />

        <Route path="/home" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
