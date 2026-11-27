export const normalize = (s: string): string => {
  return s.replace(/\s+/g, " ").trim();
};
