import { describe, expect, it } from 'vitest';
import { autoplayAllowed, type ConnectionInfo } from './video-autoplay';

const wifi: ConnectionInfo = { type: 'wifi', effectiveType: '4g' };
const cellular: ConnectionInfo = { type: 'cellular', effectiveType: '4g' };
const unknownType: ConnectionInfo = { effectiveType: '4g' }; // an iPhone says nothing, a desktop browser says no type

describe('when a video may start by itself', () => {
  it('"Never" means never', () => {
    expect(autoplayAllowed('never', wifi, false)).toBe(false);
    expect(autoplayAllowed('never', undefined, false)).toBe(false);
  });

  it('"Always" means yes on any normal connection', () => {
    expect(autoplayAllowed('always', wifi, false)).toBe(true);
    expect(autoplayAllowed('always', cellular, false)).toBe(true);
    expect(autoplayAllowed('always', undefined, false)).toBe(true);
    expect(autoplayAllowed('always', unknownType, false)).toBe(true);
  });

  it('"Wi-Fi only" plays on Wi-Fi or a cable, never on mobile data, and waits for a tap when the phone cannot say', () => {
    expect(autoplayAllowed('wifi', wifi, false)).toBe(true);
    expect(autoplayAllowed('wifi', { type: 'ethernet' }, false)).toBe(true);
    expect(autoplayAllowed('wifi', cellular, false)).toBe(false);
    expect(autoplayAllowed('wifi', { type: 'bluetooth' }, false)).toBe(false);
    expect(autoplayAllowed('wifi', unknownType, false)).toBe(false);
    expect(autoplayAllowed('wifi', undefined, false)).toBe(false);
  });

  it('Data saver mode stops it, even on Wi-Fi and even when the person chose "Always"', () => {
    expect(autoplayAllowed('wifi', { ...wifi, saveData: true }, false)).toBe(false);
    expect(autoplayAllowed('always', { ...wifi, saveData: true }, false)).toBe(false);
  });

  it('a slow network (2G or 3G) stops it, even when the person chose "Always"', () => {
    for (const effectiveType of ['slow-2g', '2g', '3g']) {
      expect(autoplayAllowed('always', { type: 'wifi', effectiveType }, false), effectiveType).toBe(false);
      expect(autoplayAllowed('wifi', { type: 'wifi', effectiveType }, false), effectiveType).toBe(false);
    }
  });

  it('a person who asked their phone for less movement gets no moving video by itself, unless they chose "Always"', () => {
    expect(autoplayAllowed('wifi', wifi, true)).toBe(false);
    expect(autoplayAllowed('always', wifi, true)).toBe(true);
    expect(autoplayAllowed('never', wifi, true)).toBe(false);
  });
});
