import { create } from "zustand";
import { api } from "../lib/api";

let authRequest = null;
let authVersion = 0;

export const useAuthStore = create((set) => ({
  user: null,
  isCheckingAuth: true,

  setUser: (user) => {
    authVersion += 1;
    authRequest = null;
    set({ user, isCheckingAuth: false });
  },

  updateUsage: (usage) =>
    set((state) => ({
      user: state.user ? { ...state.user, usage } : null,
    })),

  checkAuth: () => {
    if (authRequest) return authRequest;

    const version = authVersion;

    set({ isCheckingAuth: true });

    authRequest = Promise.resolve().then(async () => {
      try {
        const data = await api.getProfile();

        if (version !== authVersion) return;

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
        if (version === authVersion) {
          set({ user: null, isCheckingAuth: false });
        }
      } finally {
        if (version === authVersion) {
          authRequest = null;
        }
      }
    });

    return authRequest;
  },

  logout: async () => {
    authVersion += 1;
    authRequest = null;

    try {
      await api.logout();
    } finally {
      set({ user: null, isCheckingAuth: false });
    }
  },
}));
