import { create } from "zustand";
import { api } from "../lib/api";

export const useAuthStore = create((set) => ({
  user: null,
  isCheckingAuth: true,

  setUser: (user) => set({ user, isCheckingAuth: false }),

  updateUsage: (usage) =>
    set((state) => ({
      user: state.user ? { ...state.user, usage } : null,
    })),

  checkAuth: async () => {
    set({ isCheckingAuth: true });
    try {
      const data = await api.getProfile();
      set({
        user: data.user || {
          id: data.id,
          name: data.name,
          age: data.age,
          email: data.email,
          usage: data.usage,
          createdAt: data.createdAt,
        },
        isCheckingAuth: false,
      });
    } catch {
      set({ user: null, isCheckingAuth: false });
    }
  },

  logout: async () => {
    try {
      await api.logout();
    } finally {
      set({ user: null });
    }
  },
}));
