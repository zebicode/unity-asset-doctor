/**
 * App icons and launcher images must use exact platform sizes (72x72, 87x87, ...)
 * and file names (Icon-App-20x20@2x.png), so size and naming rules skip them.
 */
const ICON_PATH_PATTERNS = [
  /\.appiconset\//i, // Xcode asset catalog
  /(^|\/)mipmap-[a-z]+dpi\//i, // Android launcher resources
  /(^|\/)(ic_launcher|appicon|icon-app|app_icon|app-icon)[^/]*$/i,
];

export function isPlatformIcon(relativePath: string): boolean {
  return ICON_PATH_PATTERNS.some((re) => re.test(relativePath));
}
