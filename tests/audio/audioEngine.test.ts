import { describe, it, expect } from 'vitest';
import { AudioEngine } from '../../src/audio/audioEngine';

describe('AudioEngine safety & mute controls', () => {
  it('fails silently without throwing when AudioContext is unavailable or locked, and tracks mute/volume state', () => {
    const audio = new AudioEngine(); // Node has no window.AudioContext
    expect(() => audio.unlock()).not.toThrow();
    expect(() => audio.updateContinuous(0.8, true, 20)).not.toThrow();
    expect(() => audio.playGunshot('shotgun', 10)).not.toThrow();
    expect(() => audio.playExplosion(5)).not.toThrow();
    expect(() => audio.playCashChime()).not.toThrow();
    expect(() => audio.playWasted()).not.toThrow();
    expect(() => audio.playPickup()).not.toThrow();
    expect(() => audio.playMissionComplete()).not.toThrow();
    expect(() => audio.playMissionFail()).not.toThrow();

    expect(audio.toggleMute()).toBe(true);
    expect(audio.isMuted()).toBe(true);
    audio.setVolume(1.5);
    expect(audio.getVolume()).toBe(1);
    audio.setVolume(-0.2);
    expect(audio.getVolume()).toBe(0);
    audio.dispose();
  });
});
