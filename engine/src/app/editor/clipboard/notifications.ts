import type { ClipboardImageResolution, Editor } from '@open-pencil/core'
import { messageStores } from '@open-pencil/vue/i18n'

import { toast } from '@/app/shell/ui'
import { stageHost } from '@/app/stage/host'

export function notifyClipboardImageResolution({
  total,
  missing,
  fetchAttempted,
  clips = 0
}: ClipboardImageResolution) {
  if (clips > 0 || stageHost) {
    const media = messageStores.media.get()
    toast.warning(clips ? media.missingClip : media.fileHint)
    return
  }
  const messages = messageStores.files.get()
  if (!fetchAttempted) {
    toast.warning(
      total === 1
        ? messages.clipboardImageUnavailableWeb
        : messages.clipboardImagesUnavailableWeb({ count: total })
    )
    return
  }

  toast.error(
    missing === 1
      ? messages.clipboardImageFetchFailed
      : messages.clipboardImagesFetchFailed({ count: missing })
  )
}

export function bindClipboardNotifications(editor: Editor) {
  return editor.onEditorEvent('clipboard:images-missing', notifyClipboardImageResolution)
}
