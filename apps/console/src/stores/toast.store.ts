import { create } from 'zustand'

export type Toast = { id: number; message: string; tone: 'ok' | 'error' }

const SHOW_MS = 6000
let next = 1

type ToastState = { toasts: Toast[]; dismiss: (id: number) => void }

/** The toasts on screen, newest last. Any screen adds one with `toast()`. */
export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))

/** Shows a short message in the corner for a few seconds. */
export function toast(message: string, tone: Toast['tone'] = 'ok') {
  const id = next++
  useToasts.setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, message, tone }] }))
  setTimeout(() => useToasts.getState().dismiss(id), SHOW_MS)
}
