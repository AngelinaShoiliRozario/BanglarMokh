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
  call?: Call;
}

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
  const first = await deps.db.users.byPhoneHash(hmacHex(config.keys.phone, `+351${PEOPLE[0]!.number}`));
  if (first && (await deps.db.friends.count(first.id)) > 0) {
    console.log('Demo data is already there. To start again, delete the database file and run the seed again.');
    printPeople();
    await deps.db.close();
    return;
  }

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
    p.call = caller(data.accessToken);
    if (data.isNewUser) await p.call('PATCH', '/v1/me', { name: p.name, nameBn: p.nameBn, city: p.city, district: p.district, bio: p.bio, speaks: p.speaks });
  }
  for (const p of PEOPLE) await signIn(p);
  const P = Object.fromEntries(PEOPLE.map((p) => [p.key, p])) as Record<string, Required<Person>>;

  {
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
    const q1 = await P.rafi!.call('POST', '/v1/posts', { kind: 'help', topic: 'papers', audience: 'public', text: 'How do I renew my residence card? My appointment is next month and I am not sure which papers to bring.' });
    const a1 = await P.tanvir!.call('POST', `/v1/posts/${q1.id}/replies`, { text: 'Bring your passport, the old card, proof of address and your NISS statement. Arrive 20 minutes early.' });
    await P.farhana!.call('POST', `/v1/posts/${q1.id}/replies`, { text: 'Also print the booking confirmation. Phones sometimes do not work at the door.' });
    await P.jannat!.call('POST', `/v1/replies/${a1.id}/helpful`);
    await P.farhana!.call('POST', `/v1/replies/${a1.id}/helpful`);
    await P.rafi!.call('POST', `/v1/posts/${q1.id}/solution`, { replyId: a1.id });

    const q2 = await P.farhana!.call('POST', '/v1/posts', { kind: 'help', topic: 'health', audience: 'public', text: 'Where can I register for a family doctor (médico de família) in Lisbon?' });
    await P.tanvir!.call('POST', `/v1/posts/${q2.id}/replies`, { text: 'Go to your local health centre (centro de saúde) with your passport and residence card.' });
    await P.nusrat!.call('POST', '/v1/posts', { kind: 'post', audience: 'public', topic: 'housing', text: 'A room is free near Martim Moniz from next month. Message me if you are interested. Please never pay a deposit before you see the room.' });
    await P.jannat!.call('POST', '/v1/posts', { kind: 'post', audience: 'public', text: 'Bangla book fair in Lisbon this Saturday. Families welcome!' });
    await P.imran!.call('POST', '/v1/posts', { kind: 'post', audience: 'friends', text: 'Anyone want to share a ride to Faro on Sunday?' });
    await P.sumaiya!.call('POST', '/v1/posts', { kind: 'post', audience: 'group', groupId: gid('portuguese'), text: 'Free Portuguese class on Wednesday evenings. Bring a notebook.' });
    await P.rafi!.call('POST', '/v1/posts', { kind: 'post', audience: 'public', topic: 'language', text: 'Tip: the phrase "Pode repetir, por favor?" works every time. It means "Can you repeat that, please?"' });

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

  // The seed logged every person in through the real login flow. Forget those one-time codes now, otherwise the
  // 60-second wait would block you when you log in as a demo person right after seeding.
  await deps.db.auth.otp.purgeOlderThan(new Date(Date.now() + 60_000).toISOString());

  printPeople();
  await app.close();
  await deps.db.close();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
