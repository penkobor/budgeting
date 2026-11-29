/**
 * Everything that makes the skin app look like a separate product lives here:
 * the name on the home screen, the URL folder and the manifest colours.
 * `vite.skin.config.ts` imports this file, so renaming the app is a one-line change
 * (plus the <title> in `moj-ebalnik/index.html`).
 */
export const BRAND = {
  name: 'Мой ебальник',
  shortName: 'Ебальник',
  tagline: 'уход за кожей за 10 секунд в день',
  /** URL folder under the Pages site: https://<user>.github.io/<repo>/<path>/ */
  path: 'moj-ebalnik',
  themeLight: '#faf5ef',
  themeDark: '#1c1616',
} as const
