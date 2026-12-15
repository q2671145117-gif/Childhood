import { useLayoutEffect, useState, type RefObject } from 'react'

// Keep the final geometry for scroll restoration. Native lazy loading alone
// may fetch a dozen stacked prints more than three phone screens away.
export function useApproach(ref: RefObject<HTMLElement | null>, present: boolean, screens: number) {
  const [near, setNear] = useState(false)
  useLayoutEffect(() => {
    if (near || !present || !ref.current) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setNear(true)
      },
      { rootMargin: Math.round(innerHeight * screens) + 'px 0px' },
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [near, present, ref, screens])
  return near
}
