import { memo, useId } from 'react'

function Cosmo({ kind, seed }: { kind: string; seed: string }) {
  return (
    <>
      {Array.from({ length: 9 }, (_, i) => (
        <g
          key={i}
          transform={
            'rotate(' +
            (i * 40 + [6, 2, -5, 6][i % 4]) +
            ') scale(' +
            (1 - (i % 3) * 0.08) +
            ' ' +
            (1 - (i % 4) * 0.048) +
            ')'
          }
        >
          <path
            d="M1 0Q-6-3-10-23T-15-48L-9-46-8-51-3-48 1-52 5-49 10-50 13-44 17-43Q17-23 1 0Z"
            fill={'url(#' + kind + ')'}
            fillOpacity={0.84 + (i % 4) * 0.05}
          />
          <path
            d="M0-5Q-3-17-8-40M0-6Q0-29 1-46M1-5Q6-25 10-41M5-17L10-35M-3-19L-4-40"
            stroke="#9e4725"
            fill="none"
            opacity=".38"
            strokeWidth=".58"
          />
        </g>
      ))}
      <circle r="11" fill={'url(#' + seed + ')'} />
      {Array.from({ length: 44 }, (_, i) => (
        <ellipse
          key={i}
          rx="1.15"
          ry="1.36"
          cx={Math.cos(i * 2.4) * Math.sqrt(i) * 1.55}
          cy={Math.sin(i * 2.4) * Math.sqrt(i) * 1.6}
          fill={['#cf711e', '#7e370a', '#ffd641', '#97510b', '#ecad28'][i % 5]}
        />
      ))}
    </>
  )
}

export const Herbarium = memo(function Herbarium() {
  const id = useId()
  return (
    <svg aria-hidden className="herbarium" viewBox="0 0 320 320" fill="none">
      <defs>
        <linearGradient id={id + 'y'} x2="0" y2="1">
          <stop stopColor="#fbd44b" />
          <stop offset=".52" stopColor="#f6ab1e" />
          <stop offset="1" stopColor="#bc5309" />
        </linearGradient>
        <linearGradient id={id + 'o'} x2="0" y2="1">
          <stop stopColor="#ffb55e" />
          <stop offset=".5" stopColor="#ed692a" />
          <stop offset="1" stopColor="#ad3818" />
        </linearGradient>
        <radialGradient id={id + 's'}>
          <stop stopColor="#632b08" />
          <stop offset="1" stopColor="#cf7518" />
        </radialGradient>
        <linearGradient id={id + 'g'} x2="1" y2=".6">
          <stop stopColor="#40552d" />
          <stop offset=".56" stopColor="#79874d" />
          <stop offset="1" stopColor="#b2a549" />
        </linearGradient>
        <g id={id + 'grass'}>
          <path
            d="M0 0Q32-36 20-94M10-12Q26-28 39-29M15-29Q6-41 0-51M19-44Q32-59 43-59M22-62Q16-74 14-79"
            stroke="#99824d"
            strokeWidth="1"
          />
          {[
            [21, -94, -12],
            [42, -31, 55],
            [-3, -55, -35],
            [46, -61, 54],
            [10, -85, -32],
          ].map(([x, y, a]) => (
            <g key={x} transform={'translate(' + x + ' ' + y + ') rotate(' + a + ')'}>
              <path d="M0 8Q4-1 0-10Q-5-3 0 8Z" fill="#ac7939" />
              <path d="M0 5L-1-18" stroke="#a2863c" strokeWidth=".6" />
            </g>
          ))}
        </g>
        <g id={id + 'leaf'}>
          <path
            d="M0 0Q-7-28-35-39Q-29-20-16-14L-22-23Q-13-18 0 0Z M-6-12Q-8-24-18-39Q-7-33-6-12Z M-26-32Q-38-38-46-54Q-29-42-26-32Z"
            fill={'url(#' + id + 'g)'}
          />
          <path d="M0 0Q-15-25-33-38" stroke="#5c5f33" strokeWidth=".9" />
        </g>
      </defs>
      <g strokeLinecap="round" strokeLinejoin="round">
        <use href={'#' + id + 'grass'} transform="translate(169 216) rotate(-47) scale(1.05)" />
        <use href={'#' + id + 'grass'} transform="translate(187 207) rotate(28) scale(.87)" />
        <use href={'#' + id + 'grass'} transform="translate(180 159) rotate(8) scale(1.13)" />
        <g stroke={'url(#' + id + 'g)'} strokeWidth="2.8">
          <path d="M207 298Q145 209 129 71M147 160Q124 144 81 158M173 230Q184 176 222 132" />
          <path d="M175 300Q170 262 176 214T165 92" strokeWidth="1.74" />
        </g>
        <use href={'#' + id + 'leaf'} transform="translate(171 220) rotate(-15) scale(1.13)" />
        <use href={'#' + id + 'leaf'} transform="translate(184 204) rotate(15) scale(-1.23 1.23)" />
        <use href={'#' + id + 'leaf'} transform="translate(188 268) rotate(-17) scale(1.24)" />
        <use href={'#' + id + 'leaf'} transform="translate(145 164) rotate(-12) scale(-1.1 1.08)" />
        <use href={'#' + id + 'leaf'} transform="translate(124 151) rotate(-6) scale(.78)" />
        <g transform="translate(128 78) rotate(-9) scale(1.16)">
          <Cosmo kind={id + 'y'} seed={id + 's'} />
        </g>
        <g transform="translate(223 135) rotate(25) scale(.89 .83)">
          <Cosmo kind={id + 'o'} seed={id + 's'} />
        </g>
        <g transform="translate(80 153) rotate(-37) scale(.59 .51)">
          <Cosmo kind={id + 'y'} seed={id + 's'} />
        </g>
      </g>
    </svg>
  )
})
