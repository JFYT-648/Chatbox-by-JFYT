import type { DocumentParserType } from '@shared/types/settings'

/**
 * Pure selection logic for the document parser settings screen.
 *
 * Lifted out of the component so it can be tested without a DOM: the screen is
 * rendered by a route and by a Storybook story, and the reasoning below is
 * entirely about which options exist on which platform.
 */

export interface DocumentParserOption {
  value: DocumentParserType
  label: string
  /**
   * True when the parser can only work where the renderer reaches the main process
   * over IPC.
   */
  desktopOnly?: boolean
}

export const ALL_PARSER_OPTIONS: DocumentParserOption[] = [
  // Runs in the renderer on every platform: MobilePlatform and WebPlatform both
  // implement parseFileLocally through parseFileLocallyInBrowser, and only desktop
  // adds a native fast path. An earlier revision marked this desktop-only, which
  // left the option list empty wherever platform.type was not 'desktop' and crashed
  // the settings page in resolveCurrentParserType.
  { value: 'local', label: 'Local' },
  // Genuinely desktop-only: MinerU is a cloud service reached through the main
  // process, and MobilePlatform.getKnowledgeBaseController() throws, so its
  // connection test could never run.
  { value: 'mineru', label: 'MinerU', desktopOnly: true },
]

export function getAvailableParserOptions(isDesktop: boolean): DocumentParserOption[] {
  return ALL_PARSER_OPTIONS.filter((opt) => !(opt.desktopOnly && !isDesktop))
}

/**
 * Resolves the type the select should show.
 *
 * A stored type that is no longer offered — the removed Chatbox AI cloud parser, or
 * a desktop-only parser on web — must never be displayed as selected, so it falls
 * back to the platform default to keep the select and its description in agreement.
 *
 * The empty-list case is not defensive noise: `options[0]` used to be indexed
 * unguarded inside a useMemo, and an empty list threw a TypeError that tore down the
 * whole settings page through the error boundary. Returning the stored type keeps
 * the page renderable and shows what is actually configured.
 */
export function resolveCurrentParserType(
  storedType: DocumentParserType,
  platformDefaultType: DocumentParserType,
  options: DocumentParserOption[]
): DocumentParserType {
  if (options.length === 0) {
    return storedType
  }
  if (storedType !== 'none' && options.some((opt) => opt.value === storedType)) {
    return storedType
  }
  return options.some((opt) => opt.value === platformDefaultType)
    ? platformDefaultType
    : (options[0] as DocumentParserOption).value
}
