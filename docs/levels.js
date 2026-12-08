export const HSK_LEVELS = [1, 2, 3, 4, 5, 6, 7];
export function levelName(level) {
  return level === 7 ? '7–9' : String(level);
}
export function levelLabel(level) {
  return level ? `HSK ${levelName(level)} 级` : '未收录';
}
