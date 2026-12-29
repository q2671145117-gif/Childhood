export const adminRoom = /^admin(\/|$)/
// Neither the illustrated map nor the private studio needs a public
// catalogue on a fresh visit. Use the same test in the HTML and runtime.
export const separateEntry = /^(admin(\/|$)|map$)/
export const inStudio = () => adminRoom.test(location.hash.replace(/^#\//, ''))
export const usesCopy = (path: string) =>
  !/^#\/(teacher|kids|dates|growth|find|screening|map)(\/|$)/.test(path)

// Vite reads the same map for cold links as the app uses for a visit.
// Match the outer room and, if applicable, one inner presentation.
export const roomPlan = [
  [/^$/, 'Home'],
  [/^map$/, 'Atlas'],
  [/^(teacher|kids)(\/|$)/, 'Gallery'],
  [/^dates(\/|$)/, 'Archive'],
  [/^growth(\/|$)/, 'Growth'],
  [/^future(\/|$)/, 'Future'],
  [/^find(\/|$)/, 'Find'],
  [/^screening(\/|$)/, 'Screening'],
  [adminRoom, 'AdminGate'],
  [/^teacher$/, 'LightHall'],
  [/^teacher\/spreads$/, 'Spreads'],
  [/^(teacher|kids)\/passage$/, 'PassageGallery'],
  [/^(teacher|kids)\/index$/, 'Contact'],
  [/^kids$/, 'DryingLine'],
  [/^kids\/wall$/, 'PhotoWall'],
  [/^kids\/colors$/, 'ColorStudy'],
  [/^dates$/, 'Orbit'],
  [/^dates\/year$/, 'Annual'],
  [/^dates\/train$/, 'Train'],
  [/^dates\/\d{4}-\d\d-\d\d\/duet$/, 'LightTable'],
  [/^dates\/\d{4}-\d\d-\d\d$/, 'Day'],
] as const
