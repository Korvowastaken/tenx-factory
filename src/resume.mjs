// When to try an unfinished case again: soon at first, then every few minutes, for about half an hour in all.
const DELAYS_S = [10, 20, 40, 60, 120, 180, 300, 300, 300, 300];
export const resumeDelay = tries => (tries < DELAYS_S.length ? DELAYS_S[tries] * 1000 : null);
