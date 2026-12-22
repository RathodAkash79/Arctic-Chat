'use client';

import { create } from 'zustand';
import type { Theme } from '@/types';

function applyTheme(theme: Theme) {
  if (typeof window === 'undefined') return;
  const resolved =
    theme === 'system'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : theme;
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.classList.toggle('dark', resolved === 'dark');
}

function getInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'dark';
  return (localStorage.getItem('theme') as Theme | null) || 'dark';
}

interface UIState {
  activeChatId: string | null;
  setActiveChatId: (chatId: string | null) => void;

  isRightPanelOpen: boolean;
  setRightPanelOpen: (open: boolean) => void;

  isNewChatOpen: boolean;
  setNewChatOpen: (open: boolean) => void;

  isNewGroupOpen: boolean;
  setNewGroupOpen: (open: boolean) => void;

  isSettingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;

  onlineUserIds: string[];
  setOnlineUserIds: (ids: string[]) => void;

  typingByChat: Record<string, string[]>;
  setTypingForChat: (chatId: string, userIds: string[]) => void;

  theme: Theme;
  setTheme: (theme: Theme) => void;
}

export const useUIStore = create<UIState>((set) => {
  const initialTheme = getInitialTheme();
  applyTheme(initialTheme);

  return {
    activeChatId: null,
    setActiveChatId: (activeChatId) => set({ activeChatId }),

    isRightPanelOpen: false,
    setRightPanelOpen: (isRightPanelOpen) => set({ isRightPanelOpen }),

    isNewChatOpen: false,
    setNewChatOpen: (isNewChatOpen) => set({ isNewChatOpen }),

    isNewGroupOpen: false,
    setNewGroupOpen: (isNewGroupOpen) => set({ isNewGroupOpen }),

    isSettingsOpen: false,
    setSettingsOpen: (isSettingsOpen) => set({ isSettingsOpen }),

    onlineUserIds: [],
    setOnlineUserIds: (onlineUserIds) => set({ onlineUserIds }),

    typingByChat: {},
    setTypingForChat: (chatId, userIds) =>
      set((state) => ({
        typingByChat: { ...state.typingByChat, [chatId]: userIds },
      })),

    theme: initialTheme,
    setTheme: (theme) => {
      if (typeof window !== 'undefined') {
        localStorage.setItem('theme', theme);
        applyTheme(theme);
      }
      set({ theme });
    },
  };
});
