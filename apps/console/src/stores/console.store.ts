import { create } from 'zustand'
import { persist } from 'zustand/middleware'

type ConsoleState = {
  /** The project every screen shows, by ID; null until the projects load. */
  project: string | null
  /** The services opened most recently, newest first, for the home page. */
  recent: string[]
  setProject: (project: string) => void
  visit: (kind: string) => void
}

/** UI state every screen shares, kept in localStorage across visits. */
export const useConsole = create<ConsoleState>()(
  persist(
    (set) => ({
      project: null,
      recent: [],
      setProject: (project) => set({ project }),
      visit: (kind) => set((s) => ({ recent: [kind, ...s.recent.filter((k) => k !== kind)].slice(0, 6) })),
    }),
    { name: 'cloudhatch-console' },
  ),
)
