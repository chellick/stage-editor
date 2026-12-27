import { noop } from 'es-toolkit/function'

import { downloadBlob } from '@/app/document/io/browser'
import { pickBrowserSaveFile } from '@/app/document/io/capability'

import { reportCsv } from './report'
import type { SlideReport } from './schema'

export async function saveAudienceReport(rows: SlideReport[]) {
  const filename = 'Stage audience.csv'
  const handle = await pickBrowserSaveFile({ suggestedName: filename })
  const bytes = new TextEncoder().encode(reportCsv(rows))
  if (!handle) {
    downloadBlob(bytes, filename, 'text/csv')
    return
  }
  const stream = await handle.createWritable()
  try {
    await stream.write(bytes)
    await stream.close()
  } catch (error) {
    await stream.abort().catch(noop)
    throw error
  }
}
