import type { ChatDetail, Conversation } from '@banglarmokh/contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ui/Toast';
import { chatsApi, usersApi } from '@/lib/api/endpoints';
import { ApiError } from '@/lib/api/http';
import { ME, loginAsMe, profile, renderApp } from '@/test-utils';
import { GroupCall } from './GroupCall';
import { IncomingCall } from './IncomingCall';
import { VideoCall } from './VideoCall';
import { VoiceCall } from './VoiceCall';

vi.mock('@/lib/api/endpoints', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/endpoints')>();
  return {
    ...actual,
    usersApi: { ...actual.usersApi, profile: vi.fn() },
    chatsApi: { ...actual.chatsApi, get: vi.fn(), direct: vi.fn(), send: vi.fn() },
  };
});

const PEER = 'friend-0001';
const GROUP = 'group-0001';

function Pages() {
  return (
    <Routes>
      <Route path="/call/incoming/:userId" element={<IncomingCall />} />
      <Route path="/call/voice/:userId" element={<VoiceCall />} />
      <Route path="/call/video/:userId" element={<VideoCall />} />
      <Route path="/call/group/:chatId" element={<GroupCall />} />
      <Route path="/chats" element={<p>chat list page</p>} />
      <Route path="/chats/new" element={<p>new group page</p>} />
      <Route path="/chats/:id" element={<p>one chat page</p>} />
    </Routes>
  );
}
const at = (route: string) => renderApp(<Pages />, route);

const brief = (id: string, name: string) => ({ id, name, avatarUrl: null, city: 'Lisbon' });
function groupChat(over: Partial<ChatDetail> = {}): ChatDetail {
  const members = [brief(ME.id, ME.name), brief('farhana-01', 'Farhana Akter'), brief('imran-001', 'Imran Hossain'), brief('nusrat-01', 'Nusrat Jahan')];
  return {
    id: GROUP,
    kind: 'group',
    title: 'Lisbon Bangla Friends',
    photoUrl: null,
    preview: [],
    peer: null,
    peerOnline: false,
    memberCount: members.length,
    lastMessage: null,
    unreadCount: 0,
    context: null,
    muted: false,
    updatedAt: '2026-12-01T00:00:00.000Z',
    members: members.map((user) => ({ user, role: 'member' as const })),
    adminsOnlyEdit: false,
    createdBy: null,
    viewerRole: 'member',
    ...over,
  };
}

// Calling is only a preview: these two must never be used by any call screen.
const getUserMedia = vi.fn();
const fetchSpy = vi.fn();

beforeEach(() => {
  vi.mocked(usersApi.profile).mockReset().mockResolvedValue(profile({ id: PEER }));
  vi.mocked(chatsApi.get).mockReset().mockResolvedValue(groupChat());
  vi.mocked(chatsApi.direct).mockReset().mockResolvedValue({ id: 'chat-0000001' } as Conversation);
  vi.mocked(chatsApi.send).mockReset();
  getUserMedia.mockReset();
  fetchSpy.mockReset();
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia, getDisplayMedia: getUserMedia } });
  vi.stubGlobal('fetch', fetchSpy);
  useToast.setState({ message: null });
  loginAsMe();
});

afterEach(() => {
  // The strongest promise of the preview: nothing was recorded and nothing went to the network.
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a call link that is not usable', () => {
  it.each([
    ['voice call', '/call/voice/x'],
    ['video call', '/call/video/not valid!'],
    ['incoming call', '/call/incoming/abc'],
    ['group call', '/call/group/x'],
  ])('shows "not valid" for a bad address (%s) and asks the server nothing', async (_name, route) => {
    await at(route);
    expect(await screen.findByRole('alert')).toHaveTextContent('This call link is not valid.');
    expect(usersApi.profile).not.toHaveBeenCalled();
    expect(chatsApi.get).not.toHaveBeenCalled();
  });

  it('does not let you call yourself', async () => {
    await at(`/call/voice/${ME.id}`);
    expect(await screen.findByRole('alert')).toHaveTextContent('This call link is not valid.');
    expect(usersApi.profile).not.toHaveBeenCalled();
  });

  it('never shows a call screen for a person you blocked', async () => {
    vi.mocked(usersApi.profile).mockResolvedValue(profile({ id: PEER, blockedByViewer: true }));
    await at(`/call/video/${PEER}`);
    expect(await screen.findByRole('alert')).toHaveTextContent('This call link is not valid.');
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('shows the error with a retry button when the person cannot be loaded, and tries again', async () => {
    const user = userEvent.setup();
    vi.mocked(usersApi.profile).mockRejectedValueOnce(new ApiError(0, 'network', 'offline'));
    await at(`/call/voice/${PEER}`);
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { name: 'Rahim Uddin' })).toBeInTheDocument();
    expect(usersApi.profile).toHaveBeenCalledTimes(2);
  });

  it('says "not valid" for a one-to-one chat, because a group call needs a group', async () => {
    vi.mocked(chatsApi.get).mockResolvedValue(groupChat({ kind: 'direct' }));
    await at(`/call/group/${GROUP}`);
    expect(await screen.findByRole('alert')).toHaveTextContent('This call link is not valid.');
  });
});

describe('every call screen tells the truth: it is only a preview', () => {
  it.each([
    ['incoming call', `/call/incoming/${PEER}`],
    ['voice call', `/call/voice/${PEER}`],
    ['video call', `/call/video/${PEER}`],
    ['group call', `/call/group/${GROUP}`],
  ])('shows the "Preview only" note on the %s', async (_name, route) => {
    await at(route);
    expect(await screen.findByRole('note')).toHaveTextContent(/Preview only\. Calling is not connected yet/);
    expect(screen.getByRole('note')).toHaveTextContent(/camera and microphone are not used/);
  });
});

describe('incoming call', () => {
  it('shows who is calling and where each button goes', async () => {
    await at(`/call/incoming/${PEER}`);

    expect(await screen.findByRole('heading', { name: 'Rahim Uddin' })).toBeInTheDocument();
    expect(screen.getByText('Incoming video call...')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Decline' })).toHaveAttribute('href', '/chats');
    expect(screen.getByRole('link', { name: 'Voice only' })).toHaveAttribute('href', `/call/voice/${PEER}`);
    expect(screen.getByRole('link', { name: 'Accept' })).toHaveAttribute('href', `/call/video/${PEER}`);
  });

  it('says "Friend" for a friend only', async () => {
    vi.mocked(usersApi.profile).mockResolvedValue(profile({ id: PEER, relation: 'none' }));
    await at(`/call/incoming/${PEER}`);
    await screen.findByRole('heading', { name: 'Rahim Uddin' });
    expect(screen.queryByText(/^Friend/)).not.toBeInTheDocument();
  });

  it('sends nothing when a quick reply is pressed, and says so', async () => {
    const user = userEvent.setup();
    await at(`/call/incoming/${PEER}`);
    await user.click(await screen.findByRole('button', { name: "Can't talk now" }));

    expect(useToast.getState().message).toBe('Preview only. Nothing was sent.');
    expect(chatsApi.send).not.toHaveBeenCalled();
    expect(chatsApi.direct).not.toHaveBeenCalled();
  });

  it('declining goes to the chat list', async () => {
    const user = userEvent.setup();
    await at(`/call/incoming/${PEER}`);
    await user.click(await screen.findByRole('link', { name: 'Decline' }));
    expect(await screen.findByText('chat list page')).toBeInTheDocument();
  });
});

describe('voice call', () => {
  it('starts a stopwatch that is marked as a preview', async () => {
    await at(`/call/voice/${PEER}`);
    expect(await screen.findByText('00:00 · Preview')).toBeInTheDocument();
  });

  it('counts the seconds', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    await at(`/call/voice/${PEER}`);
    await screen.findByRole('heading', { name: 'Rahim Uddin' });

    act(() => {
      vi.advanceTimersByTime(65_000);
    });

    expect(screen.getByText('01:05 · Preview')).toBeInTheDocument();
  });

  it('mute only changes the screen: the button text and the status line', async () => {
    const user = userEvent.setup();
    await at(`/call/voice/${PEER}`);
    await user.click(await screen.findByRole('button', { name: 'Mute' }));

    expect(screen.getByRole('button', { name: 'Unmute' })).toBeInTheDocument();
    expect(screen.getByText(/· You are muted/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Unmute' }));
    expect(screen.queryByText(/You are muted/)).not.toBeInTheDocument();
  });

  it('the speaker button tells screen readers whether it is on', async () => {
    const user = userEvent.setup();
    await at(`/call/voice/${PEER}`);
    const speaker = await screen.findByRole('button', { name: 'Speaker' });
    expect(speaker).toHaveAttribute('aria-pressed', 'false');
    await user.click(speaker);
    expect(speaker).toHaveAttribute('aria-pressed', 'true');
  });

  it('video and add-people are links, and End goes back to the chat list', async () => {
    const user = userEvent.setup();
    await at(`/call/voice/${PEER}`);

    expect(await screen.findByRole('link', { name: 'Video' })).toHaveAttribute('href', `/call/video/${PEER}`);
    expect(screen.getByRole('link', { name: 'Add people' })).toHaveAttribute('href', '/chats/new');

    await user.click(screen.getByRole('button', { name: 'End' }));
    expect(await screen.findByText('chat list page')).toBeInTheDocument();
  });

  it('"Message" opens the one-to-one chat', async () => {
    const user = userEvent.setup();
    await at(`/call/voice/${PEER}`);
    await user.click(await screen.findByRole('button', { name: 'Message' }));

    expect(await screen.findByText('one chat page')).toBeInTheDocument();
    expect(chatsApi.direct).toHaveBeenCalledWith(PEER);
  });

  it('"Message" shows the server reason when you are not friends, and stays on the call screen', async () => {
    const user = userEvent.setup();
    vi.mocked(chatsApi.direct).mockRejectedValue(new ApiError(403, 'forbidden', 'Only friends can chat'));
    await at(`/call/voice/${PEER}`);
    await user.click(await screen.findByRole('button', { name: 'Message' }));

    await waitFor(() => expect(useToast.getState().kind).toBe('error'));
    expect(useToast.getState().message).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Rahim Uddin' })).toBeInTheDocument();
  });
});

describe('video call', () => {
  it('shows the person and a small "You" picture', async () => {
    await at(`/call/video/${PEER}`);
    expect(await screen.findByRole('heading', { name: 'Rahim Uddin' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'You' })).toBeInTheDocument();
    expect(screen.getByText('00:00 · Preview')).toBeInTheDocument();
  });

  it('microphone: the button name changes and "You are muted" is announced', async () => {
    const user = userEvent.setup();
    await at(`/call/video/${PEER}`);
    await user.click(await screen.findByRole('button', { name: 'Turn microphone off' }));

    expect(screen.getByRole('button', { name: 'Turn microphone on' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('You are muted');

    await user.click(screen.getByRole('button', { name: 'Turn microphone on' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('camera: shows "Camera off" in your picture and the button name changes', async () => {
    const user = userEvent.setup();
    await at(`/call/video/${PEER}`);
    await user.click(await screen.findByRole('button', { name: 'Turn camera off' }));

    expect(within(screen.getByRole('group', { name: 'You' })).getByText('Camera off')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Turn camera on' })).toBeInTheDocument();
  });

  it('"Switch camera" is switched off when there is no picture of you to turn around', async () => {
    await at(`/call/video/${PEER}`);
    expect(await screen.findByRole('button', { name: 'Switch camera' })).toBeDisabled();
  });

  it('speaker starts on, as in the design', async () => {
    const user = userEvent.setup();
    await at(`/call/video/${PEER}`);
    const speaker = await screen.findByRole('button', { name: 'Speaker' });
    expect(speaker).toHaveAttribute('aria-pressed', 'true');
    await user.click(speaker);
    expect(speaker).toHaveAttribute('aria-pressed', 'false');
  });

  it('"End call" goes back to the chat list', async () => {
    const user = userEvent.setup();
    await at(`/call/video/${PEER}`);
    await user.click(await screen.findByRole('button', { name: 'End call' }));
    expect(await screen.findByText('chat list page')).toBeInTheDocument();
  });

  it('"Add people" goes to the new group screen', async () => {
    await at(`/call/video/${PEER}`);
    expect(await screen.findByRole('link', { name: 'Add people to this call' })).toHaveAttribute('href', '/chats/new');
  });
});

describe('group call', () => {
  it('shows the group name, the member count and one tile for each person (you are in the third place)', async () => {
    await at(`/call/group/${GROUP}`);

    expect(await screen.findByRole('heading', { name: 'Lisbon Bangla Friends' })).toBeInTheDocument();
    expect(screen.getByText('4 in group · 00:00')).toBeInTheDocument();

    const tiles = screen.getAllByRole('button', { pressed: false });
    expect(tiles.map((b) => b.getAttribute('aria-label'))).toEqual(['Farhana Akter, Not connected', 'Imran Hossain, Not connected', 'You', 'Nusrat Jahan, Not connected']);
  });

  it('shows at most six tiles', async () => {
    const many = [ME.id, 'a-0000001', 'b-0000001', 'c-0000001', 'd-0000001', 'e-0000001', 'f-0000001', 'g-0000001'];
    vi.mocked(chatsApi.get).mockResolvedValue(
      groupChat({
        memberCount: many.length,
        members: many.map((id, i) => ({ user: brief(id, id === ME.id ? ME.name : `Person ${i}`), role: 'member' as const })),
      }),
    );
    await at(`/call/group/${GROUP}`);
    await screen.findByRole('heading', { name: 'Lisbon Bangla Friends' });
    expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(6);
  });

  it('a tile can be pinned and unpinned (aria-pressed), only one at a time', async () => {
    const user = userEvent.setup();
    await at(`/call/group/${GROUP}`);
    const farhana = await screen.findByRole('button', { name: 'Farhana Akter, Not connected' });
    const imran = screen.getByRole('button', { name: 'Imran Hossain, Not connected' });

    await user.click(farhana);
    expect(farhana).toHaveAttribute('aria-pressed', 'true');

    await user.click(imran);
    expect(farhana).toHaveAttribute('aria-pressed', 'false');
    expect(imran).toHaveAttribute('aria-pressed', 'true');

    await user.click(imran);
    expect(imran).toHaveAttribute('aria-pressed', 'false');
  });

  it('your own tile follows your microphone and camera buttons', async () => {
    const user = userEvent.setup();
    await at(`/call/group/${GROUP}`);
    await user.click(await screen.findByRole('button', { name: 'Turn microphone off' }));
    expect(screen.getByRole('button', { name: 'You, Muted' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Turn camera off' }));
    expect(screen.getByRole('button', { name: 'You, Camera off, Muted' })).toBeInTheDocument();
  });

  it('switch camera is off, "Open group chat" is a link, and Leave goes back to the group chat', async () => {
    const user = userEvent.setup();
    await at(`/call/group/${GROUP}`);

    expect(await screen.findByRole('button', { name: 'Switch camera' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Open group chat' })).toHaveAttribute('href', `/chats/${GROUP}`);

    await user.click(screen.getByRole('button', { name: 'Leave call' }));
    expect(await screen.findByText('one chat page')).toBeInTheDocument();
  });
});
