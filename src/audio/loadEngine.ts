import type { SketchEngine } from './engine'

let enginePromise: Promise<SketchEngine> | null = null
let loaded: SketchEngine | null = null

export function peekEngine(): SketchEngine | null {
  return loaded
}

export function loadEngine(): Promise<SketchEngine> {
  if (!enginePromise) {
    enginePromise = import('./engine').then((mod) => {
      loaded = mod.engine
      return mod.engine
    })
  }
  return enginePromise
}
