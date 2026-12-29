import type { Attribution } from './leafCredit'
import './signature.css'

export function Signature({ by }: { by?: Attribution }) {
  if (!by) return null
  const role = by.roles[0]
  const roles = by.roles.join('、')
  return (
    <em
      role="img"
      className="leaf-sign"
      data-role={role}
      title={by.name + roles}
      aria-label={by.name + roles}
    >
      <svg
        width="26"
        height="23"
        viewBox="0 0 26 23"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
        aria-hidden
      >
        {role === '拍摄' ? (
          <>
            <path d="M2 7L6.5 6.5 8 3 14 2.4 16 5.6 21.4 5Q23.5 5 23.5 6.7L24 17Q24 19 22 19L4 20.1Q2 20.2 2 18Z" />
            <path d="M12.8 8.6a4.1 4.1 0 1 0 .2 8.2 4.1 4.1 0 0 0-.2-8.2ZM19.8 8.4l.8-.1" />
          </>
        ) : role === '创作' ? (
          <>
            <path d="M3 17.8 4 12 15 1.7Q16 .8 17.1 2L19 4Q20 5 18.6 6.4L8 16.8ZM4 12l4 4.8m4.6-12.5 4 4.1M2 21Q6 19 15 20T24 18" />
          </>
        ) : (
          <>
            <path d="M2 7 2.5 3 7 2M19 2l4 1 .5 4m.3 9-.6 4-4.2.6M7 21l-4.5-1-.6-4M7 17C7 10.8 18.1 10 18.6 17" />
            <path d="M9.7 7.6a3.2 3.2 0 1 0 6.4 0 3.2 3.2 0 1 0-6.4 0" />
          </>
        )}
      </svg>
      <b>{by.name}</b>
      {role}
      {by.roles.length > 1 && <small>、{by.roles.slice(1).join('、')}</small>}
    </em>
  )
}
