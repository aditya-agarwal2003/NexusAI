import { create } from "zustand";

const THEME_KEY = "nexusai-theme";
const MODEL_KEY = "nexusai-selected-model";

const getInitialTheme = () => {
  if (typeof window === "undefined") return "dark";
  const saved = window.localStorage.getItem(THEME_KEY);
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
};

const applyThemeClass = (theme) => {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (theme === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
};

const initialTheme = getInitialTheme();
applyThemeClass(initialTheme);

export const useUIStore = create((set) => ({
  theme: initialTheme,
  sidebarOpen: typeof window !== "undefined" ? window.innerWidth >= 1024 : true,
  selectedModel:
    typeof window !== "undefined" ? window.localStorage.getItem(MODEL_KEY) || "" : "",
  memoryDrawerOpen: false,
  toasts: [],

  setTheme: (theme) => {
    applyThemeClass(theme);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(THEME_KEY, theme);
    }
    set({ theme });
  },

  toggleTheme: () =>
    set((state) => {
      const next = state.theme === "dark" ? "light" : "dark";
      applyThemeClass(next);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(THEME_KEY, next);
      }
      return { theme: next };
    }),

  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),

  setSelectedModel: (modelId) => {
    if (typeof window !== "undefined" && modelId) {
      window.localStorage.setItem(MODEL_KEY, modelId);
    }
    set({ selectedModel: modelId });
  },

  setMemoryDrawerOpen: (open) => set({ memoryDrawerOpen: open }),

  addToast: ({ title, description = "", variant = "info", duration = 4000 }) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts, { id, title, description, variant }],
    }));
    if (duration > 0) {
      setTimeout(() => {
        set((state) => ({
          toasts: state.toasts.filter((t) => t.id !== id),
        }));
      }, duration);
    }
    return id;
  },

  removeToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
}));
