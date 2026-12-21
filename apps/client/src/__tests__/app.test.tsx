import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { App } from '../App';
import { parseLocationPath } from '../lib/router';
import { useAuthStore } from '../store/useAuthStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useSafetyStore } from '../store/useSafetyStore';

describe('Client PWA, SPA Routes & Design System', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/');
    useAuthStore.setState({
      token: null,
      expiresAt: null,
      profile: null,
      safetyAcceptedLocally: false,
    });
    useSettingsStore.getState().resetSettings();
    useSafetyStore.getState().endMatchSafetyReset();
  });

  it('parses all required SPA routes including /room/:inviteToken without 404', () => {
    expect(parseLocationPath('/').name).toBe('home');
    expect(parseLocationPath('/play').name).toBe('play');
    expect(parseLocationPath('/create-room').name).toBe('create-room');
    expect(parseLocationPath('/join').name).toBe('join');
    expect(parseLocationPath('/leaderboards').name).toBe('leaderboards');
    expect(parseLocationPath('/settings').name).toBe('settings');

    const roomRoute = parseLocationPath('/room/5mQp8KxV7rT2nY4aZcL1Dw');
    expect(roomRoute).toEqual({
      name: 'room',
      path: '/room/5mQp8KxV7rT2nY4aZcL1Dw',
      inviteToken: '5mQp8KxV7rT2nY4aZcL1Dw',
    });
  });

  it('blocks progression past Welcome until all 4 safety commitments are accepted', () => {
    render(<App />);
    const submitBtn = screen.getByTestId('accept-safety-btn');
    expect(submitBtn).toBeDisabled();

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes.length).toBe(4);
    for (const box of checkboxes) {
      fireEvent.click(box);
    }

    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);

    expect(screen.getByText(/Player Profile/i)).toBeInTheDocument();
    expect(screen.getByText(/Non-Photo Emblem Avatar/i)).toBeInTheDocument();
  });

  it('exposes global Safety Controls (Pause Match, Hide Labels, Stop Camera, End Match)', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /safety/i }));

    expect(screen.getByRole('button', { name: /pause match/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /hide labels/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /camera stopped|stop camera/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /end match/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /pause match/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/Safety Pause active/i);
  });

  it('applies color-blind, high-contrast, reduced-motion, and audio controls on Settings', () => {
    useAuthStore.setState({
      token: 'wve1.test.token',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      safetyAcceptedLocally: true,
      profile: {
        id: '11111111-1111-4111-8111-111111111111',
        displayName: 'NovaWolf',
        avatarId: 'wolf-crest',
        preferredTeam: 'wolves',
        safetyAcceptedAt: new Date().toISOString(),
        safetyVersion: '1.0.0',
        createdAt: new Date().toISOString(),
      },
    });

    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: /settings/i })[0]!);

    fireEvent.change(screen.getByLabelText(/Color-Blind Team Palette/i), {
      target: { value: 'deuteranopia' },
    });
    fireEvent.click(screen.getByRole('switch', { name: /High-Contrast HUD/i }));
    fireEvent.click(screen.getByRole('switch', { name: /Reduced Motion/i }));
    fireEvent.click(screen.getByRole('switch', { name: /Mono Audio Output/i }));

    expect(document.documentElement.dataset.colorblind).toBe('deuteranopia');
    expect(document.documentElement.dataset.highContrast).toBe('true');
    expect(document.documentElement.dataset.reducedMotion).toBe('true');
    expect(useSettingsStore.getState().settings.audioMonoOutput).toBe(true);
    expect(screen.getByText(/Interactive Sci-Fi Audio Lab/i)).toBeInTheDocument();
  });
});
