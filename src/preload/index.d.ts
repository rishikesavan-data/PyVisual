import type { PyVisualApi } from '../shared/ipc'

declare global {
  interface Window {
    pyvisual: PyVisualApi
  }
}

export {}
