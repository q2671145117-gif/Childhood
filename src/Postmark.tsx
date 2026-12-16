import { useId } from 'react'

export function Postmark({ label = '小 小 的 镜 头' }: { label?: string }) {
  const arc = useId()
  return (
    <svg
      className="postmark"
      aria-hidden
      viewBox="0 0 188 124"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g transform="rotate(-11,62,62)">
        <circle cx="62" cy="62" r="57" strokeWidth="1.65" strokeDasharray="42 .4 36 1.4 52 .5" />
        <circle cx="62" cy="62" r="53" strokeWidth=".9" />
        <circle cx="62" cy="62" r="36" strokeWidth="1.1" strokeDasharray="61 .5 12 .7" />
        <path id={arc} d="M22 62a40 40 0 1 1 80 0" stroke="none" />
        <text fontFamily="var(--serif)" fontSize="12" fill="currentColor" stroke="none" textAnchor="middle">
          <textPath href={'#' + arc} startOffset="50%">
            {label}
          </textPath>
        </text>
        <path d="M38 59L88 40 64 85 58 67 38 59ZM58 67 88 40 54 64M54 64 53 78 61 75" strokeWidth="1.75" />
        <circle cx="18" cy="63" r="1.9" fill="currentColor" />
        <circle cx="106" cy="63" r="1.9" fill="currentColor" />
        <path id={arc + 'b'} d="M13 62a49 49 0 1 0 98 0" stroke="none" />
        <text
          fontFamily="var(--roman)"
          fontSize="11.5"
          letterSpacing=".6"
          fontWeight="600"
          fill="currentColor"
          stroke="none"
          textAnchor="middle"
        >
          <textPath href={'#' + arc + 'b'} startOffset="50%">
            Childhood in Light
          </textPath>
        </text>
      </g>
      <path
        d="M107 44Q125 34 143 45T181 43 M111 54Q128 46 145 55T181 53 M114 64Q128 58 143 65T181 63 M110 74Q128 66 143 75T181 73 M106 84Q125 76 143 85T181 83"
        strokeWidth="1.55"
        strokeDasharray="9 .7 24 .5"
      />
    </svg>
  )
}
