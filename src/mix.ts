export type Ambience = 'room' | 'leaves' | 'surf' | 'rain' | 'night'
export type Mix = { music: number; sound: number; ambience: Ambience }
export const original: Mix = { music: 100, sound: 100, ambience: 'room' }
export const silent = ({ music, sound }: Mix) => !music && !sound
