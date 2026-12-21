import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { RoomSummary, SignedInvite } from '@wve/shared';

interface RoomState {
  lastCreatedRoom: RoomSummary | null;
  lastCreatedInvite: SignedInvite | null;
  pendingJoinToken: string | null;
  setCreatedRoom: (room: RoomSummary, invite: SignedInvite) => void;
  updateRoomSummary: (room: RoomSummary) => void;
  updateInvite: (invite: SignedInvite | null) => void;
  setPendingJoinToken: (token: string | null) => void;
  clearCreatedRoom: () => void;
}

export const useRoomStore = create<RoomState>()(
  persist(
    (set) => ({
      lastCreatedRoom: null,
      lastCreatedInvite: null,
      pendingJoinToken: null,
      setCreatedRoom: (room, invite) =>
        set({ lastCreatedRoom: room, lastCreatedInvite: invite }),
      updateRoomSummary: (room) =>
        set((state) =>
          state.lastCreatedRoom?.id === room.id ? { lastCreatedRoom: room } : state,
        ),
      updateInvite: (invite) => set({ lastCreatedInvite: invite }),
      setPendingJoinToken: (token) => set({ pendingJoinToken: token }),
      clearCreatedRoom: () => set({ lastCreatedRoom: null, lastCreatedInvite: null }),
    }),
    {
      name: 'shootar-room-v1',
      partialize: (state) => ({
        lastCreatedRoom: state.lastCreatedRoom,
        lastCreatedInvite: state.lastCreatedInvite,
      }),
    },
  ),
);
