import { MyHomeKernel } from './kernel'

// Bundle IIFE per JavaScriptCore: l'app Apple TV legge `globalThis.MyHomeKernel`.
;(globalThis as unknown as { MyHomeKernel: typeof MyHomeKernel }).MyHomeKernel = MyHomeKernel
