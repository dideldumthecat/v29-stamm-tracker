/** jsdom has no media queries, which the header needs. An EventTarget lets a test report a change of the width. */
export const wideScreen = new EventTarget()
window.matchMedia = () => wideScreen as MediaQueryList

/** What a test returns from a stubbed `matchMedia`. */
export const mediaList = (matches: boolean) =>
  Object.assign(new EventTarget(), { matches }) as EventTarget & { matches: boolean }
