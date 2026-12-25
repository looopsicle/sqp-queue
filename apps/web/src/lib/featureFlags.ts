export const HIDE_WALL_CLIMBING = true;
export const HIDE_ACCOUNT_DATA = true;
export const HIDE_NAVBAR_SCAN_QR = true;
export const HIDE_REGISTERED_ACCOUNTS = true;
export const HIDE_MOBILE_NAVBAR = true;

export function isAttractionVisible(id: string): boolean {
  return !(HIDE_WALL_CLIMBING && id === "wall-climbing");
}
