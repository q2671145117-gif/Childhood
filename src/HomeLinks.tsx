import { ArrowUpRight } from 'lucide-react'
import { Camera } from './Marks'

function Book() {
  return (
    <svg
      viewBox="0 0 110 86"
      fill="none"
      aria-hidden="true"
      stroke="#515d4c"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g transform="rotate(-7 54 48)">
        <path d="M8 25Q28 19 51 37Q75 20 100 25L97 74Q80 67 54 79Q30 67 11 71Z" fill="#e0e6d6" />
        <path d="M12 21Q30 17 52 31Q73 16 95 21L92 65Q74 62 53 75Q34 63 15 64Z" fill="#fffef9" />
        <path
          d="M52 32L53 74M22 51Q33 51 43 57M23 57Q26 56 36 60M62 46Q73 39 85 39M62 53Q74 46 80 46M62 60Q72 54 78 54"
          strokeWidth="1.4"
        />
        <path d="M65 26L64 40L69 35L73 37V23" fill="#efd296" strokeWidth="1.4" />
        <path
          d="M34 46Q32 31 23 27M33 39Q36 31 41 32M30 36Q26 36 22 32Q17 23 30 30ZM35 36C37 25 46 29 46 29Q44 35 35 36"
          fill="#aec69b"
          strokeWidth="1.6"
        />
      </g>
      <g stroke="#ce9533" strokeWidth="2.4">
        <path d="M78 10L80 4M88 12L94 6M96 18L102 16" />
      </g>
    </svg>
  )
}
function Post() {
  return (
    <svg
      viewBox="0 0 110 86"
      fill="none"
      aria-hidden="true"
      stroke="#4c7790"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g transform="rotate(7 56 49)">
        <path d="M11 32Q23 26 51 9Q54 7 59 10L98 32L97 77L13 76Z" fill="#dbe9ee" />
        <path d="M25 47L24 16L86 15L85 50" fill="#fffef9" />
        <path
          d="M55 39C36 28 52 22 55 30C61 18 73 30 55 39"
          fill="#e9a48d"
          stroke="#b56d56"
          strokeWidth="1.5"
        />
        <path d="M12 32L49 54Q54 59 60 54L98 32L97 77L13 76Z" fill="#f8fcfa" />
        <path d="M13 75L43 51M96 77L66 52" />
      </g>
      <path d="M9 26Q12 26 16 28M8 15L13 19M19 8L20 13" stroke="#ce9533" strokeWidth="2.4" />
    </svg>
  )
}

export function HomeLinks({ showDates }: { showDates: boolean }) {
  return (
    <nav aria-label="继续浏览" className="indexes">
      {showDates && (
        <a className="index-date" href="#/dates">
          <Camera />
          <span>
            时光相册
            <ArrowUpRight />
            <em>Photographic diary</em>
          </span>
        </a>
      )}
      <a href="#/growth">
        <Book />
        <span>
          成长小册
          <ArrowUpRight />
          <em>Growing up</em>
        </span>
      </a>
      {!showDates && (
        <svg className="index-trail" viewBox="0 0 260 60" aria-hidden="true">
          <path
            d="M3 29 C45 8 122 85 143 38 C159 -1 115 16 138 40 C161 60 195 9 257 25"
            strokeDasharray="3 7"
            strokeLinecap="round"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>
      )}
      <a href="#/future">
        <Post />
        <span>
          写给未来
          <ArrowUpRight />
          <em>Dear future</em>
        </span>
      </a>
    </nav>
  )
}
