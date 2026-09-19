import { CHATBOX_AI_PARSER_LICENSE_KEY_REQUIRED_ERROR } from '@shared/file-parse-errors'
import { ChatboxAIAPIError } from '@shared/models/errors'

// Non-desktop platforms have no local parser to fall back to, so the message can
// only explain why the file cannot be parsed — there is no Chatbox AI account to
// sign in to in this build.
export const CHATBOX_AI_PARSER_SIGN_IN_ONLY_I18N_KEY =
  'This file needs the hosted Chatbox AI parser, which this build does not include.'

export function getFileParseErrorI18nKey(errorCode: string, isDesktopLike: boolean): string | undefined {
  if (errorCode === CHATBOX_AI_PARSER_LICENSE_KEY_REQUIRED_ERROR && !isDesktopLike) {
    return CHATBOX_AI_PARSER_SIGN_IN_ONLY_I18N_KEY
  }
  return ChatboxAIAPIError.codeNameMap[errorCode]?.i18nKey
}
