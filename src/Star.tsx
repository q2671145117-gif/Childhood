// Traced once around the five points, like a soft pencil mark.
export function Star({ lit }: { lit: boolean }) {
  return (
    <svg
      viewBox="0 0 28 28"
      aria-hidden
      className="tiny-star"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      <path
        stroke="currentColor"
        strokeWidth="1.52"
        fill={lit ? '#ffc755' : 'none'}
        d="M13.6 2.4Q14 1.8 14.3 2.6L17.7 10L25.7 10.3Q26.7 10.3 26 11L19.7 16L22.1 24.3Q22.4 25.6 21.4 24.8L14.1 20.4L7.6 25.1Q6.4 25.8 6.8 24.5L9.1 16.3L2.2 11.6Q1.1 10.5 2.1 10.3L10.3 9.9Z"
      />
      {lit && (
        <path
          stroke="#e49b20"
          strokeWidth=".9"
          d="M14 5L12 12L5.8 11.9L12 15L9.3 22L14.5 18.3L19.2 21.1L17 15.9L22 11.7"
        />
      )}
    </svg>
  )
}
