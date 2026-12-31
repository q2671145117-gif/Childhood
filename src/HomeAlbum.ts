// All the chapters after the first scroll travel together. Their styles
// and controls do not have to arrive before the cover can be displayed.
import { memo } from 'react'
import { HomeLinks as Desk } from './HomeLinks'
import { Diptychs as Pairs } from './Diptychs'
import { PhotoRibbon as Roll } from './PhotoRibbon'

export { Departure } from './railway/Departure'
export const PhotoRibbon = memo(Roll)
export const HomeLinks = memo(Desk)
export const Diptychs = memo(Pairs)
