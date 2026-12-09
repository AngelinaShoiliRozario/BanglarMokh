/**
 * Demo data for local development: the people, posts, stories and chats of the design.
 *   npm run seed            (from the project root)
 * It talks to the app through its normal API, so every rule (privacy, friends-only chat ...) is respected.
 * It will NOT run in production.
 */
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import { buildDeps } from '../deps.js';
import { hmacHex } from '../lib/crypto.js';
import { demoPicture, type Scene } from './seed-images.js';

type Call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, body?: unknown) => Promise<any>;
interface Person {
  key: string;
  name: string;
  nameBn?: string;
  city: string;
  district: string | null;
  country: 'PT' | 'BD';
  number: string;
  bio: string;
  speaks?: string;
  id?: string;
  token?: string;
  call?: Call;
}

/**
 * The work card of some demo people (trade, skills, languages, jobs and training). Shafiq opens his card to everybody and is open
 * to work, so a stranger can see one; the others keep it for friends (the default), so the privacy rule can be seen too.
 */
const WORK: Record<
  string,
  {
    trade: string;
    skills: string[];
    languages: Array<{ name: string; level: string }>;
    visibility?: 'everyone';
    openToWork?: { on: boolean; from: string | null; audience: 'everyone' | 'employers' | 'nobody' };
    jobs: Array<{ title: string; employer: string; city: string; startMonth: string; endMonth: string | null }>;
    training: Array<{ kind: 'training' | 'licence'; title: string; issuer?: string; year?: number | null; validUntil?: string | null }>;
  }
> = {
  rafi: {
    trade: 'Community helper',
    skills: ['Translation', 'Paperwork help', 'Driving'],
    languages: [{ name: 'Bangla', level: 'native' }, { name: 'Portuguese', level: 'b1' }, { name: 'English', level: 'b2' }],
    jobs: [{ title: 'Warehouse assistant', employer: 'Logistica Sul', city: 'Lisbon', startMonth: '2024-03', endMonth: null }],
    training: [{ kind: 'licence', title: 'Driving licence B', validUntil: '2031-05-01' }],
  },
  tanvir: {
    trade: 'Kitchen helper',
    skills: ['Cooking', 'Cleaning', 'Food safety'],
    languages: [{ name: 'Bangla', level: 'native' }, { name: 'Portuguese', level: 'a2' }],
    jobs: [{ title: 'Kitchen helper', employer: 'Cantina Alfama', city: 'Lisbon', startMonth: '2023-09', endMonth: null }],
    training: [{ kind: 'training', title: 'HACCP food safety', issuer: 'ACT Lisboa', year: 2025 }],
  },
  shafiq: {
    trade: 'Farm worker',
    skills: ['Fruit picking', 'Tractor driving', 'Irrigation'],
    languages: [{ name: 'Bangla', level: 'native' }, { name: 'Portuguese', level: 'a1' }],
    visibility: 'everyone',
    openToWork: { on: true, from: '2027-01-10', audience: 'everyone' },
    jobs: [
      { title: 'Farm worker', employer: 'Herdade do Sol', city: 'Odemira', startMonth: '2023-04', endMonth: '2026-11' },
      { title: 'Fruit picker', employer: 'Quinta Verde', city: 'Alentejo', startMonth: '2022-06', endMonth: '2023-03' },
    ],
    training: [{ kind: 'training', title: 'Safe use of pesticides', issuer: 'DGAV', year: 2024 }],
  },
  sumaiya: {
    trade: 'Bangla teacher',
    skills: ['Teaching children', 'Reading and writing'],
    languages: [{ name: 'Bangla', level: 'native' }, { name: 'English', level: 'c1' }, { name: 'Portuguese', level: 'b1' }],
    jobs: [],
    training: [],
  },
};

const PEOPLE: Person[] = [
  { key: 'rafi', name: 'Rafi Ahmed', nameBn: 'রাফি আহমেদ', city: 'Lisbon', district: 'Sylhet', country: 'PT', number: '912000001', bio: 'From Sylhet. I live in Lisbon and like to help new arrivals.', speaks: 'Bangla, Portuguese, English' },
  { key: 'tanvir', name: 'Tanvir Hasan', city: 'Lisbon', district: 'Dhaka', country: 'PT', number: '912000002', bio: 'Kitchen worker. Happy to share tips about work rights.' },
  { key: 'nusrat', name: 'Nusrat Jahan', city: 'Porto', district: 'Sylhet', country: 'PT', number: '912000003', bio: 'Studying Portuguese. Looking for a study partner.' },
  { key: 'farhana', name: 'Farhana Akter', city: 'Lisbon', district: 'Noakhali', country: 'PT', number: '912000004', bio: 'Nurse assistant. Ask me about the SNS health system.' },
  { key: 'imran', name: 'Imran Chowdhury', city: 'Algarve', district: 'Chattogram', country: 'PT', number: '912000005', bio: 'Works in a hotel in Albufeira.' },
  { key: 'jannat', name: 'Jannat Ara', city: 'Lisbon', district: 'Cumilla', country: 'PT', number: '912000006', bio: 'Tailor. I post about local events.' },
  { key: 'arif', name: 'Arif Mia', city: 'Setúbal', district: 'Sylhet', country: 'PT', number: '912000007', bio: 'New in Portugal.' },
  { key: 'rahim', name: 'Rahim Uddin', city: 'Lisbon', district: 'Dhaka', country: 'PT', number: '912000008', bio: 'Driver. Weekend football in Amadora.' },
  { key: 'sumaiya', name: 'Sumaiya Islam', city: 'Lisbon', district: 'Sylhet', country: 'PT', number: '912000009', bio: 'Teacher of Bangla for children.' },
  { key: 'shafiq', name: 'Shafiq Rahman', city: 'Alentejo', district: 'Noakhali', country: 'PT', number: '912000010', bio: 'Farm worker near Odemira.' },
];

async function main(): Promise<void> {
  const base = loadConfig();
  if (base.isProd) throw new Error('The seed script never runs in production.');
  // Seeding makes many requests from one place, so rate limits are off, and codes are echoed so we can log in.
  const config = loadConfig({ ...process.env, RATE_LIMIT: 'false', DEV_OTP_ECHO: 'true' });
  const deps = buildDeps(config);
  await deps.db.migrate();

  const printPeople = () => {
    console.log('\nDemo people (log in with the phone number, the code is shown by the API in development):');
    for (const p of PEOPLE) console.log(`  ${p.name.padEnd(16)} ${p.country === 'PT' ? '+351' : '+880'} ${p.number}`);
  };
  // Already seeded? Then there is nothing to do (and asking for new login codes would be refused for a minute).
  // A database seeded before pictures existed only gets the new picture posts added ("top up"); nothing else is touched.
  const first = await deps.db.users.byPhoneHash(hmacHex(config.keys.phone, `+351${PEOPLE[0]!.number}`));
  const baseDone = !!first && (await deps.db.friends.count(first.id)) > 0;
  const picturesDone = baseDone && (await deps.db.posts.anyWithMedia());
  if (baseDone && picturesDone) {
    console.log('Demo data is already there. To start again, delete the database file and run the seed again.');
    printPeople();
    await deps.db.close();
    return;
  }
  if (baseDone) console.log('Demo people and posts are already there. Adding the sample posts with pictures...');

  const app = await buildApp(deps);
  await app.ready();

  const caller = (token: string): Call => async (method, url, body) => {
    const res = await app.inject({
      method,
      url,
      headers: { authorization: `Bearer ${token}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      ...(body !== undefined ? { payload: JSON.stringify(body) } : {}),
    });
    const json = res.body ? JSON.parse(res.body) : null;
    if (res.statusCode >= 400) throw new Error(`${method} ${url} -> ${res.statusCode} ${res.body}`);
    return json;
  };

  async function signIn(p: Person): Promise<void> {
    const body = { country: p.country, number: p.number };
    const req = await app.inject({ method: 'POST', url: '/v1/auth/otp/request', payload: body });
    if (req.statusCode === 429) throw new Error(`Login codes for ${p.name} were asked for less than a minute ago. Wait a minute and run the seed again.`);
    const { challengeId, devCode } = req.json();
    const ver = await app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { ...body, challengeId, code: devCode } });
    const data = ver.json();
    p.id = data.user.id;
    p.token = data.accessToken;
    p.call = caller(data.accessToken);
    if (data.isNewUser) {
      await p.call('PATCH', '/v1/me', { name: p.name, nameBn: p.nameBn, city: p.city, district: p.district, bio: p.bio, speaks: p.speaks });
      const w = WORK[p.key];
      if (w) {
        await p.call('PATCH', '/v1/me', {
          trade: w.trade,
          skills: w.skills,
          languages: w.languages,
          ...(w.visibility ? { workVisibility: w.visibility } : {}),
          ...(w.openToWork ? { openToWork: w.openToWork } : {}),
        });
        for (const job of w.jobs) await p.call('POST', '/v1/me/work-history', job);
        for (const item of w.training) await p.call('POST', '/v1/me/trainings', item);
      }
    }
  }
  for (const p of PEOPLE) await signIn(p);
  const P = Object.fromEntries(PEOPLE.map((p) => [p.key, p])) as Record<string, Required<Person>>;

  if (!baseDone) {
    // Friends of Rafi, and two waiting requests
    const befriend = async (a: Required<Person>, b: Required<Person>) => {
      const sent = await a.call('POST', '/v1/friends/requests', { userId: b.id });
      if (sent.status === 'requested') await b.call('POST', `/v1/friends/requests/${sent.requestId}/accept`);
    };
    for (const k of ['tanvir', 'nusrat', 'farhana', 'imran', 'jannat']) await befriend(P.rafi!, P[k]!);
    await befriend(P.tanvir!, P.farhana!);
    await befriend(P.nusrat!, P.jannat!);
    await P.arif!.call('POST', '/v1/friends/requests', { userId: P.rafi!.id });
    await P.rahim!.call('POST', '/v1/friends/requests', { userId: P.rafi!.id });

    // Groups
    const groups = (await P.rafi!.call('GET', '/v1/groups')).items as Array<{ id: string; slug: string }>;
    const gid = (slug: string) => groups.find((g) => g.slug === slug)!.id;
    for (const [who, slugs] of Object.entries({ rafi: ['lisbon', 'papers'], tanvir: ['lisbon', 'papers'], nusrat: ['porto', 'portuguese'], farhana: ['lisbon', 'health'], imran: ['algarve'], jannat: ['lisbon'], shafiq: ['alentejo'], sumaiya: ['portuguese'] })) {
      for (const s of slugs) await P[who]!.call('POST', `/v1/groups/${gid(s)}/join`);
    }

    // Posts
    const q1 = await P.rafi!.call('POST', '/v1/posts', { kind: 'help', tags: ['aima', 'papers'], audience: 'public', text: 'How do I renew my residence card? My appointment is next month and I am not sure which papers to bring.' });
    const a1 = await P.tanvir!.call('POST', `/v1/posts/${q1.id}/replies`, { text: 'Bring your passport, the old card, proof of address and your NISS statement. Arrive 20 minutes early.' });
    await P.farhana!.call('POST', `/v1/posts/${q1.id}/replies`, { text: 'Also print the booking confirmation. Phones sometimes do not work at the door.' });
    await P.jannat!.call('POST', `/v1/replies/${a1.id}/helpful`);
    await P.farhana!.call('POST', `/v1/replies/${a1.id}/helpful`);
    await P.rafi!.call('POST', `/v1/posts/${q1.id}/solution`, { replyId: a1.id });

    const q2 = await P.farhana!.call('POST', '/v1/posts', { kind: 'help', tags: ['health', 'saúde'], audience: 'public', text: 'Where can I register for a family doctor (médico de família) in Lisbon?' });
    await P.tanvir!.call('POST', `/v1/posts/${q2.id}/replies`, { text: 'Go to your local health centre (centro de saúde) with your passport and residence card.' });
    await P.nusrat!.call('POST', '/v1/posts', { kind: 'post', audience: 'public', tags: ['housing', 'ঘর'], text: 'A room is free near Martim Moniz from next month. Message me if you are interested. Please never pay a deposit before you see the room. #room' });
    await P.jannat!.call('POST', '/v1/posts', { kind: 'post', audience: 'public', tags: ['community'], text: 'Bangla book fair in Lisbon this Saturday. Families welcome! #bookfair' });
    await P.imran!.call('POST', '/v1/posts', { kind: 'post', audience: 'friends', text: 'Anyone want to share a ride to Faro on Sunday?' });
    await P.sumaiya!.call('POST', '/v1/posts', { kind: 'post', audience: 'group', groupId: gid('portuguese'), text: 'Free Portuguese class on Wednesday evenings. Bring a notebook.' });
    await P.rafi!.call('POST', '/v1/posts', { kind: 'post', audience: 'public', tags: ['language', 'portuguese'], text: 'Tip: the phrase "Pode repetir, por favor?" works every time. It means "Can you repeat that, please?"' });
    // A few more tags used by different people, so "Trending" has something to show.
    await P.shafiq!.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'Looking for seasonal work in the Alentejo. Does any farm need help for the harvest? #job #alentejo' });
    await P.imran!.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'Our hotel in the Algarve needs a cleaner from next month. Message me. #job' });
    await P.tanvir!.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'You can book the AIMA appointment online. Check the official site only. #aima #papers' });

    // Stories
    await P.tanvir!.call('POST', '/v1/stories', { bgColor: 'green', caption: 'Eid dinner with friends', audience: 'friends' });
    await P.nusrat!.call('POST', '/v1/stories', { bgColor: 'coral', caption: 'First day of class!', audience: 'friends' });
    await P.rafi!.call('POST', '/v1/stories', { bgColor: 'blue', caption: 'Bangla book fair on Saturday', link: { url: 'https://banglarmokh.example/events/book-fair', title: 'Book fair details' }, audience: 'friends' });

    // Chats
    const dm = await P.tanvir!.call('POST', '/v1/chats/direct', { userId: P.rafi!.id });
    for (const [who, text] of [['tanvir', 'Salam bhai, are you coming on Friday?'], ['rafi', 'Walaikum assalam! Yes, I will be there after work.'], ['tanvir', 'Great. Bring the papers we talked about.']] as const) {
      await P[who]!.call('POST', `/v1/chats/${dm.id}/messages`, { type: 'text', text });
    }
    const team = await P.rafi!.call('POST', '/v1/chats/group', { name: '16 Dec Program Team', memberIds: [P.tanvir!.id, P.nusrat!.id, P.farhana!.id] });
    for (const [who, text] of [['rafi', 'Welcome everyone. This group is for the 16 December program.'], ['nusrat', 'I can bring the flags and posters.'], ['farhana', 'I will arrange tea and snacks.'], ['tanvir', 'Sound system is on me.']] as const) {
      await P[who]!.call('POST', `/v1/chats/${team.id}/messages`, { type: 'text', text });
    }
    // Jobs and services (all names, phone numbers and prices are invented)
    await P.rahim!.call('POST', '/v1/companies', { name: 'Demo Fresh Farms Lda', city: 'Alentejo', about: 'A demo farm company for testing. Not a real business.' });
    await P.imran!.call('POST', '/v1/companies', { name: 'Demo Sunset Kitchen', city: 'Algarve', about: 'A demo restaurant for testing. Not a real business.' });
    const berry = await P.rahim!.call('POST', '/v1/jobs', { title: 'Berry picker', city: 'Alentejo', location: 'Near Odemira', category: 'agriculture', salary: '€1,000 / month', accommodation: 'shared', perks: ['Meals included', 'Transport to the field'], language: 'Basic Portuguese helps' });
    await P.rahim!.call('POST', '/v1/jobs', { title: 'Greenhouse worker', city: 'Alentejo', location: 'Near Odemira', category: 'agriculture', salary: '€1,050 / month', accommodation: 'provided', perks: ['Work contract'], language: '' });
    await P.imran!.call('POST', '/v1/jobs', { title: 'Kitchen assistant', city: 'Algarve', location: 'Albufeira', category: 'restaurant', salary: '€1,100 / month', accommodation: 'none', perks: ['Staff meal', 'Weekly day off'], language: 'Some English' });
    await P.imran!.call('POST', '/v1/jobs', { title: 'Delivery rider', city: 'Algarve', location: 'Faro', category: 'delivery', salary: '€1,200 / month', accommodation: 'none', perks: ['Scooter provided'], language: 'Basic Portuguese' });

    await P.arif!.call('PUT', '/v1/cv', { fullName: 'Arif Mia', phone: '+351 900 000 000', legalStatus: 'Residence permit', city: 'Setúbal', skills: 'Farm work, cooking, driving licence' });
    await P.arif!.call('POST', `/v1/jobs/${berry.id}/apply`, { note: 'I can start next week.' });
    const question = await P.nusrat!.call('POST', `/v1/jobs/${berry.id}/questions`, { text: 'Do I get a written contract?' });
    await P.rahim!.call('POST', `/v1/jobs/${berry.id}/questions/${question.id}/answer`, { text: 'Yes. You sign a contract before the first day.' });

    const electric = await P.tanvir!.call('POST', '/v1/services', { title: 'Home electrician', category: 'electrician', rate: '€20 / hour', area: 'Lisbon', bio: 'Sockets, lights and small repairs.' });
    await P.rahim!.call('POST', '/v1/services', { title: 'Moving help with a van', category: 'shifting', rate: '€30 / hour', area: 'Lisbon and Amadora', bio: 'Van and two people.' });
    await P.jannat!.call('POST', '/v1/services', { title: 'Laundry and ironing', category: 'laundry', rate: '€12 / bag', area: 'Lisbon', bio: 'Pick-up and delivery.' });
    const day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const booking = await P.nusrat!.call('POST', `/v1/services/${electric.id}/book`, { day, slot: 'afternoon', address: 'Rua Exemplo, Lisboa' });
    await P.tanvir!.call('PATCH', `/v1/bookings/${booking.id}`, { status: 'accepted' });
    console.log('Demo data created.');
  }

  if (!picturesDone) await seedPictures(app, P);

  // The seed logged every person in through the real login flow. Forget those one-time codes now, otherwise the
  // 60-second wait would block you when you log in as a demo person right after seeding.
  await deps.db.auth.otp.purgeOlderThan(new Date(Date.now() + 60_000).toISOString());

  printPeople();
  await app.close();
  await deps.db.close();
}


type Seeded = Record<string, Required<Person>>;
type App = Awaited<ReturnType<typeof buildApp>>;

/** Upload one demo picture through the real upload route, as this person. Returns its safe address. */
async function uploadDemo(app: App, p: Required<Person>, scene: Scene, width: number, height: number, seed: number): Promise<string> {
  const png = await demoPicture(scene, width, height, seed);
  const boundary = `----seed${Math.random().toString(16).slice(2)}`;
  const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="demo.png"\r\nContent-Type: image/png\r\n\r\n`);
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  const res = await app.inject({
    method: 'POST',
    url: '/v1/uploads?kind=image',
    payload: Buffer.concat([head, png, tail]),
    headers: { authorization: `Bearer ${p.token}`, 'content-type': `multipart/form-data; boundary=${boundary}` },
  });
  if (res.statusCode !== 201) throw new Error(`demo upload for ${p.name} failed: ${res.statusCode} ${res.body}`);
  return (res.json() as { url: string }).url;
}

/**
 * Posts with 1, 2, 3, 4, 5 and 8 pictures (wide, tall and square), so every layout of the photo grid can be seen,
 * and comments that branch (comment, reply, reply to the reply). All pictures are drawn by seed-images.ts.
 */
async function seedPictures(app: App, P: Seeded): Promise<void> {
  type Shot = [Scene, number, number];
  const wide = (s: Scene): Shot => [s, 1200, 800];
  const tall = (s: Scene): Shot => [s, 800, 1000];
  const square = (s: Scene): Shot => [s, 1000, 1000];

  const publish = async (who: Required<Person>, text: string, shots: Shot[], extra: Record<string, unknown> = {}) => {
    const media = [];
    for (const [i, [scene, w, h]] of shots.entries()) media.push({ type: 'image', url: await uploadDemo(app, who, scene, w, h, i + 1 + text.length) });
    return who.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text, media, ...extra });
  };
  const reply = (who: Required<Person>, postId: string, text: string, parentId?: string) =>
    who.call('POST', `/v1/posts/${postId}/replies`, { text, ...(parentId ? { parentId } : {}) });

  const groups = (await P.rafi!.call('GET', '/v1/groups')).items as Array<{ id: string; slug: string }>;

  // 1 picture
  const sunset = await publish(P.rafi!, 'Sunset by the river after work. Lisbon never gets old.', [wide('sunset')]);
  // 2 pictures (wide: stacked), about a room for rent
  await publish(P.nusrat!, 'The room near Martim Moniz: living room and window. Message me if you want to visit. Please never pay a deposit before you see the room.', [wide('room'), wide('rooftops')], { tags: ['housing'] });
  // 3 pictures (first one wide)
  const fair = await publish(P.jannat!, 'Bangla book fair this Saturday! Families welcome. Here is a look at the stalls. #bookfair', [wide('books'), square('bunting'), tall('shapla')], { tags: ['community'] });
  // 4 pictures
  const dinner = await publish(P.tanvir!, 'Eid dinner with friends. Thank you everyone who came!', [square('dinner'), square('dinner'), square('azulejo'), square('shapla')], { tags: ['community'] });
  // 5 pictures
  await publish(P.imran!, 'Weekend in the Algarve with the hotel team.', [wide('coast'), wide('hills'), square('sunset'), square('rooftops'), wide('coast')]);
  // 8 pictures (the grid shows 5 and "+3")
  await publish(P.farhana!, 'Getting ready for the 16 December programme. Flags, posters and a lot of tea. #community', [
    wide('bunting'), square('bunting'), tall('shapla'), wide('dinner'), square('books'), wide('classroom'), square('azulejo'), tall('bunting'),
  ]);
  // 3 pictures, first one tall (big picture on the left)
  await publish(P.rahim!, 'Sunday football in Amadora. New players are always welcome.', [tall('pitch'), square('pitch'), square('pitch')]);
  // 2 pictures (tall: side by side), in a group
  await publish(P.sumaiya!, 'Bangla class for children: this week we learned the alphabet with drawings.', [tall('classroom'), tall('books')], {
    audience: 'group',
    groupId: groups.find((g) => g.slug === 'portuguese')?.id,
  });

  // Comments that branch
  const c1 = await reply(P.tanvir!, sunset.id, 'Beautiful! Which bridge is this?');
  const r1 = await reply(P.nusrat!, sunset.id, 'The 25 de Abril. You can see it from Almada too.', c1.id);
  const r2 = await reply(P.rafi!, sunset.id, 'Yes, from the viewpoint in Almada it is even better.', r1.id);
  await reply(P.tanvir!, sunset.id, 'Thanks, I will go this weekend!', r2.id); // answers a last-level reply: placed next to it
  const c2 = await reply(P.jannat!, sunset.id, 'Please post more photos like this.');
  await reply(P.rafi!, sunset.id, 'I will!', c2.id);
  await P.jannat!.call('POST', `/v1/replies/${c1.id}/helpful`);
  await P.farhana!.call('POST', `/v1/replies/${c1.id}/helpful`);

  const f1 = await reply(P.rafi!, fair.id, 'Is there a parking place close by?');
  await reply(P.jannat!, fair.id, 'Yes, behind the school. It is free on Saturday.', f1.id);
  await reply(P.farhana!, fair.id, 'We will come with the children!');
  await reply(P.nusrat!, dinner.id, 'Everything looks so good. Save some for me next time!');
  console.log('Demo posts with pictures created.');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
