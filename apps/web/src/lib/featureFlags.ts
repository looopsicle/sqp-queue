export const HIDE_WALL_CLIMBING = true;

export function isAttractionVisible(id: string): boolean {
  return !(HIDE_WALL_CLIMBING && id === "wall-climbing");
}
