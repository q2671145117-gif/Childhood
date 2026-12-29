// Keep the header's dialog entry independent of all gallery gestures.
export const interrupted = () => document.hidden || !!document.querySelector('dialog[open],.top.expanded,.viewer-wait')
