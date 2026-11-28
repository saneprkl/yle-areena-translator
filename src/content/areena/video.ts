export const getAreenaVideoId = (): string => {
  const m = location.href.match(/(\d+-\d+)/);
  return m?.[1] ?? location.pathname;
};
