import type { connection } from './config'
import type { ReadingRegion } from './requests'
declare const __CHILDHOOD_CLOUD__:
  (NonNullable<ReturnType<typeof connection>> & { region?: ReadingRegion }) | null
export const cloud = __CHILDHOOD_CLOUD__
