import type { Reel } from './lineup'

function Pines({ trees }: { trees: number[][] }) {
  return (
    <g fill="var(--b-forest)">
      {trees.map(([x, y, k]) => (
        <path
          key={x}
          transform={'translate(' + x + ' ' + y + ') scale(' + k + ')'}
          d="M-2 1v-9l-12 1 9-17-7 3 9-17-5 2L0-60 8-36 4-38 13-21 7-23 15-7 2-9V1Z"
        />
      ))}
    </g>
  )
}

function Cottage({ at }: { at: string }) {
  return (
    <g transform={at}>
      <path d="M-26 0v-20l13-17h25l16 18V0" fill="#fff2c2" />
      <path d="M-26-21v21h24v-21" fill="var(--b-mid)" />
      <path d="M-18-31v-12h6v5M-31-18l14-20h34l15 20h-6l-12-15L0-18Z" fill="var(--b-roof)" />
      <path d="M-20-11v-5h6v5zM-10-11v-5h6v5z" fill="#ffe17e" />
      <path d="M5 0v-14h6V0m4-12h6v6h-6zM12-23h5v5h-5Z" fill="var(--b-forest)" />
      <g className="bill-hearth" fill="#fffdfa">
        <ellipse cx="-17" cy="-48" rx="4" ry="2" />
        <ellipse cx="-26" cy="-54" rx="7" ry="3" />
        <ellipse cx="-40" cy="-60" rx="9" ry="3" />
      </g>
    </g>
  )
}

function Sail({ at }: { at: string }) {
  return (
    <g transform={at}>
      <g className="bill-sail">
        <path d="M-15-7h36L13 0H-9Z" fill="var(--b-roof)" />
        <path d="M0-10v-33l-17 33ZM3-35v25h13Z" fill="#fffbd8" />
        <path d="M-13 4H15m-18 4h13" stroke="var(--b-forest)" opacity=".42" strokeLinecap="round" />
      </g>
    </g>
  )
}

function Mill() {
  return (
    <g transform="translate(125 143)">
      <path d="M-19 0l8-61h22L20 0Z" fill="#fff7d9" />
      <path d="M-16-59 0-78l16 19Z" fill="var(--b-roof)" />
      <path d="M-4 0v-12q4-6 8 0V0Zm0-25v-8h8v8Z" fill="var(--b-forest)" />
      <g transform="translate(0 -57)">
        <g className="bill-mill">
          {[0, 90, 180, 270].map((a) => (
            <g key={a} transform={'rotate(' + a + ')'}>
              <path d="M0-47V0" stroke="var(--b-forest)" strokeWidth="2" />
              <path d="M1-47h9l-2 32H1Z" fill="var(--b-roof)" />
              <path d="M1-41h8M1-23h7" stroke="#ffedaf" strokeWidth="2" />
            </g>
          ))}
          <circle r="5" fill="var(--b-forest)" />
          <circle r="2" fill="#ffcd67" />
        </g>
      </g>
    </g>
  )
}

// A little woodcut at the lower edge of the projection. All movement
// stays on the paper. It never loads previews to advertise a programme.
export function Horizon({ scene }: { scene: Reel['scene'] }) {
  return (
    <svg viewBox="0 0 800 240" className="bill-sky" fill="none" aria-hidden="true">
      <circle cx="654" cy="109" r="71" fill="var(--b-sun)" opacity=".14" />
      <circle cx="654" cy="109" r="52" fill="var(--b-sun)" opacity=".3" />
      <circle cx="654" cy="109" r="42" fill="var(--b-sun)" />
      <g className="bill-stratus" fill="#fffcdf">
        <path d="M-40 67h239q-18-7-41-7c-18-14-21-12-45-8C103 32 70 29 58 49q-31-8-43 10-44 0-55 8Z" />
        <path d="M659 98h201l-60-14-29 2c-20-21-51-8-57 0-25-4-21 8-55 12ZM520 112h103q-20-4-34-3c-14-12-28-5-37-1q-21-1-32 4Z" />
        <path d="M100 74h129m449 30h85M5 82h62" stroke="#fffbda" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g
        opacity=".68"
        stroke="var(--b-forest)"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g className="bill-gulls">
          <path d="M490 112q7-2 11 3 4-8 11-7m11-7q6-3 10 2 3-6 8-5m-36-6q3-1 6 2 2-5 6-5" />
        </g>
      </g>
      <path
        fill="var(--b-far)"
        d="M0 89 59 107 107 103 211 137 276 134 350 147 417 130 449 136 548 113 600 128 718 105 800 118v56H0Z"
      />
      <path fill="var(--b-mid)" d="M0 117q92-42 229 23l107 8 156 10c141-43 148-8 308-72v90H0Z" />
      <path fill="var(--b-water)" d="M0 156h800v84H0Z" />
      <g stroke="#fff6c9" strokeLinecap="round">
        <path
          d="M150 161h48m15 4h61m100 11h34m30 1h13m-82 4h80m4-8h42m34-13h66m-25 10h18m14 0h90m-53 5h32m-289 42h29m50-18h23m-17 4h31m-233-27h69"
          opacity=".7"
          strokeWidth="2.1"
        />
        <path
          className="bill-wake"
          d="M593 158h104m-105 7h127m-117 16h78m-46 5h36m-62 7h40m-267 11h36m-129-17h25M200 174h17"
          strokeWidth="3"
        />
      </g>
      <path fill="var(--b-near)" d="M0 85q66 55 122 48t111 19l104 12-207 9L0 158Z" />
      {scene === 'kids' ? (
        <Mill />
      ) : (
        <>
          <Cottage at="translate(113 136) scale(.87)" />
          <Cottage at="translate(161 138) scale(.58)" />
        </>
      )}
      <Pines
        trees={[
          [28, 118, 1],
          [50, 130, 0.86],
          [71, 132, 0.63],
          [192, 141, 0.53],
          [201, 143, 0.72],
          [217, 148, 0.38],
          [229, 149, 0.51],
          [246, 149, 0.26],
        ]}
      />
      <Sail at="translate(360 186) scale(.93)" />
      {scene === 'pair' && <Sail at="translate(454 171) scale(.64)" />}
      <path d="M505 183q91-9 137-26t86-32l72-28v94Z" fill="var(--b-near)" />
      <Pines
        trees={[
          [701, 147, 0.93],
          [687, 150, 0.69],
          [721, 140, 0.45],
          [739, 137, 1.19],
          [766, 139, 1.63],
          [782, 150, 1.26],
        ]}
      />
      {scene === 'teacher' && <Cottage at="translate(650 156) scale(.85)" />}
      <path
        fill="var(--b-forest)"
        d="M0 146q101-1 159 36 85 18 169 18l-67 7q-55 0-54 1 130 15 198 7 102-17 168-14 58-34 155-27l72-47v113H0Z"
      />
      <path fill="var(--b-near)" d="M0 167q58 30 145 38t113 35H0zM800 184q-40 26-86 25-49-1-75 31h161Z" />
      <path d="M132 220q-6-14-26-15M709 232q-2-22 29-41M57 181q3 20 18 16" stroke="#f1c479" strokeWidth="3" />
      <g fill="#ffe6a7">
        {Array.from({ length: 26 }, (_, i) => (
          <circle key={i} cx={i % 2 ? i * 6 : 798 - i * 6} cy={188 + ((i * 29) % 47)} r={1 + (i % 3)} />
        ))}
      </g>
    </svg>
  )
}
