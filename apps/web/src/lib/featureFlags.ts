export const HIDE_WALL_CLIMBING = true;
export const HIDE_ACCOUNT_DATA = true;

export function isAttractionVisible(id: string): boolean {
  return !(HIDE_WALL_CLIMBING && id === "wall-climbing");
}
