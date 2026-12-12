import './sunlight.css'

// Two focal planes, like the shadow of a branch across a page in the sun.
function Leaves({ near = false }) {
  return (
    <svg className={near ? 'bough near' : 'bough'} viewBox="0 0 540 390" fill="currentColor">
      <path d="M-10 11Q112 92 285 63Q108 106-10 28Z" />
      <path d="M77 62Q138 85 171 165Q139 95 68 63ZM160 73Q208 65 256 22Q219 64 168 74ZM35 76Q44 159 107 221Q36 159 28 76Z" />
      <path d="M127 67C166 49 146 13 197 -21C197 31 195 60 127 67Z" />
      <path d="M164 74C231 78 236 111 279 168C178 142 190 97 164 74Z" />
      <path d="M236 67C284 51 325 72 380 115C275 115 284 81 236 67Z" />
      <path d="M215 57C261 45 309 68 357 -21C275 -3 281 33 215 57Z" />
      <path d="M275 63C359 53 349 1 479 40C385 52 384 86 275 63Z" />
      <path d="M83 68C146 77 104 153 121 182C60 137 98 101 83 68Z" />
      <path d="M134 105C213 113 169 212 219 245C134 219 160 155 134 105Z" />
      <path d="M32 39C55 102 115 114 50 185C50 148 18 141 32 39Z" />
      <path d="M57 155C110 159 163 217 164 273C115 233 102 192 57 155Z" />
      <path d="M65 169C78 248 -1 265 27 355C-48 247 34 233 65 169Z" />
      <path d="M91 29Q157 6 140 -16L-8 -26Q15 34 91 29Z" />
    </svg>
  )
}

function Seed() {
  return (
    <svg className="wind-seed" viewBox="0 0 48 72" fill="none" stroke="currentColor" strokeLinecap="round">
      <path d="M19 66Q33 45 25 19" strokeWidth="1.3" />
      <path d="M25 22Q14 23 4 15M25 22Q10 19 7 10M25 22Q15 16 13 6M25 22Q16 9 19 3M25 22L24 2M25 22Q30 15 29 4M25 22Q35 10 35 6M25 22Q39 15 42 11M25 22Q39 21 45 17" />
      <path d="M23 59Q24 65 18 68Q17 64 23 59" fill="currentColor" />
    </svg>
  )
}

export function Sunlight() {
  return (
    <div className="sunlight" aria-hidden="true">
      <Leaves />
      <Leaves near />
      <span className="pollen" />
      <Seed />
      <Seed />
    </div>
  )
}
