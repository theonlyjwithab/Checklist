import { browserBackend } from './local'
import type { Backend } from './types'

export const backend: Backend = browserBackend()
