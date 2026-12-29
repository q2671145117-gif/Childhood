import returnCode from './return.svg?inline'

// PDF readers treat same-document hashes as page fragments. Use the other
// spelling of this static index so that every stop is an actual web link.
// Neither the current query nor any visitor state belongs on the paper.
const directory = new URL('./', location.href)
export const onPaper = (route: string) =>
  (location.pathname.endsWith('/index.html') ? './' : './index.html') + route

// Segno 1.6, error M, border 4. Only print the QR on the matching site.
// No shortener, hosted generator, query parameters or tracking redirect.
const hasCode = directory.href === 'https://q2671145117-gif.github.io/Childhood/'
export function BackToMap() {
  return (
    <a className="island-return" tabIndex={-1} href={onPaper('#/map')}>
      {directory.host + directory.pathname}#/map
      {hasCode && <img width="41" height="41" alt="" src={returnCode} />}
    </a>
  )
}
