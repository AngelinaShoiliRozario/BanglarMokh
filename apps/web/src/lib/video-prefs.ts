import { create } from 'zustand';
import { AUTOPLAY_CHOICES, DEFAULT_AUTOPLAY, type AutoplayChoice } from './video-autoplay';

/** The choice is kept on this phone (Wi-Fi or mobile data belongs to the phone, not to the account). */
const KEY = 'bm_autoplay';

function readChoice(): AutoplayChoice {
  try {
    const value = localStorage.getItem(KEY);
    return (AUTOPLAY_CHOICES as readonly string[]).includes(value ?? '') ? (value as AutoplayChoice) : DEFAULT_AUTOPLAY;
  } catch {
    return DEFAULT_AUTOPLAY;
  }
}

interface VideoPrefs {
  autoplay: AutoplayChoice;
  /**
   * Sound for videos. One tap on the sound button turns it on, and it stays on for the next videos (like Facebook).
   * It is kept only while the app is open: a new visit starts quiet, so a video never shouts in a quiet place.
   */
  soundOn: boolean;
  setAutoplay: (choice: AutoplayChoice) => void;
  setSound: (on: boolean) => void;
}

export const useVideoPrefs = create<VideoPrefs>((set) => ({
  autoplay: readChoice(),
  soundOn: false,
  setAutoplay: (autoplay) => {
    try {
      localStorage.setItem(KEY, autoplay);
    } catch {
      /* storage blocked: the choice still works until the app is closed */
    }
    set({ autoplay });
  },
  setSound: (soundOn) => set({ soundOn }),
}));
