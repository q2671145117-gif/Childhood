import { memo } from 'react'
import './lightAir.css'

// Keep the sky with the cover while the movement arrives after decode.
export const LightAir = memo(function LightAir() {
  return (
    <div className="light-air" aria-hidden>
      <svg className="morning-flight" viewBox="0 0 126 45" fill="currentColor" aria-hidden>
        <g transform="translate(8 24) rotate(9)">
          <path d="M0 0Q14-5 21 3Q26-9 41-11Q28-5 22 8L18 7Q13 1 0 0Z" />
        </g>
        <g transform="translate(57 13) scale(.71) rotate(-5)">
          <path d="M0-6Q12-5 21 3Q28-6 43-5Q29-2 22 8L18 7Q13 0 0-6Z" />
        </g>
        <g transform="translate(96 24) scale(.53) rotate(5)">
          <path d="M0-4Q12-5 19 2Q27-8 43-8Q29-4 21 6L18 6Q12-1 0-4Z" />
        </g>
      </svg>
      <div className="air-prints" />
      <div className="air-lens">
        <span />
        <span />
        <span />
      </div>
    </div>
  )
})
