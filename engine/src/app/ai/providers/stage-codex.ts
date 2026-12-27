import type { LanguageModel } from 'ai'
import { fromUint8Array } from 'js-base64'

import { messageStores } from '@open-pencil/vue/i18n'

import type { CodexRun } from '@/app/stage/codex'
import type { StageHost } from '@/app/stage/host'

type Model = Extract<LanguageModel, { specificationVersion: 'v3' }>
type Options = Parameters<Model['doGenerate']>[0]
type Answer = Awaited<ReturnType<Model['doGenerate']>>
type Stream = Awaited<ReturnType<Model['doStream']>>['stream']
type Chunk = Stream extends ReadableStream<infer T> ? T : never

// Forward only conversation content and the tool definitions made available by
// this editor turn. Credential headers, SDK metadata and local paths stay here.
export function codexRequest(options: Options, model: string): CodexRun {
  const images: CodexRun['images'] = []
  function image(mediaType: string, bytes: string | Uint8Array | URL) {
    if (bytes instanceof URL || !['image/png', 'image/jpeg', 'image/webp'].includes(mediaType))
      throw Error(messageStores.slideGPT.get().invalid)
    const data = typeof bytes === 'string' ? bytes : fromUint8Array(bytes)
    images.push({ data, mediaType })
    return { type: 'image', index: images.length }
  }
  const messages = options.prompt.map(({ role, content }) => {
    if (typeof content === 'string') return { role, content }
    const parts: unknown[] = []
    for (const part of content) {
      if (part.type === 'text') parts.push({ type: part.type, text: part.text })
      if (part.type === 'file') parts.push(image(part.mediaType, part.data))
      if (part.type === 'tool-call')
        parts.push({
          type: part.type,
          toolName: part.toolName,
          toolCallId: part.toolCallId,
          input: part.input
        })
      if (part.type === 'tool-result') {
        const output = part.output
        const result =
          output.type === 'content'
            ? output.value.map((item) => {
                if (item.type === 'image-data' || item.type === 'file-data')
                  return image(item.mediaType, item.data)
                if (item.type === 'text') return { type: item.type, text: item.text }
                return { type: item.type }
              })
            : output.type === 'execution-denied'
              ? { denied: true }
              : output.value
        parts.push({
          type: part.type,
          toolName: part.toolName,
          toolCallId: part.toolCallId,
          result
        })
      }
    }
    return { role, content: parts }
  })
  const choice = options.toolChoice
  const tools = (options.tools ?? []).flatMap((tool) => {
    if (
      tool.type !== 'function' ||
      choice?.type === 'none' ||
      (choice?.type === 'tool' && choice.toolName !== tool.name)
    )
      return []
    return [{ name: tool.name, description: tool.description, inputSchema: tool.inputSchema }]
  })
  const input = JSON.stringify({
    messages,
    tools,
    toolChoice: choice,
    responseFormat: options.responseFormat
  })
  return { id: crypto.randomUUID(), model, input, images, tools: tools.map((tool) => tool.name) }
}

/** Codex proposes tool calls. The existing editor validates their schemas,
 * applies tool permissions, records changes and supplies results on the next step. */
export function stageCodexModel(host: StageHost, model: string): Model {
  async function generate(options: Options): Promise<Answer> {
    const signal = options.abortSignal
    signal?.throwIfAborted()
    const req = codexRequest(options, model)
    function stop() {
      void host.gptStop(req.id)
    }
    signal?.addEventListener('abort', stop, { once: true })
    try {
      const answer = await host.codexRun(req)
      signal?.throwIfAborted()
      if ('error' in answer) throw Error(messageStores.slideGPT.get()[answer.error])
      const content: Answer['content'] = []
      if (answer.text) content.push({ type: 'text', text: answer.text })
      for (const call of answer.calls)
        content.push({
          type: 'tool-call',
          toolCallId: crypto.randomUUID(),
          toolName: call.name,
          input: call.arguments
        })
      return {
        content,
        warnings: [],
        finishReason: { unified: answer.calls.length ? 'tool-calls' : 'stop', raw: undefined },
        usage: {
          inputTokens: {
            total: undefined,
            noCache: undefined,
            cacheRead: undefined,
            cacheWrite: undefined
          },
          outputTokens: { total: undefined, text: undefined, reasoning: undefined }
        }
      }
    } finally {
      signal?.removeEventListener('abort', stop)
    }
  }
  return {
    specificationVersion: 'v3',
    provider: 'stage.codex',
    modelId: model || 'codex-default',
    supportedUrls: {},
    doGenerate: generate,
    async doStream(options) {
      const response = await generate(options)
      return {
        stream: new ReadableStream<Chunk>({
          start(controller) {
            controller.enqueue({ type: 'stream-start', warnings: [] })
            for (const part of response.content) {
              if (part.type === 'text') {
                const id = crypto.randomUUID()
                controller.enqueue({ type: 'text-start', id })
                controller.enqueue({ type: 'text-delta', id, delta: part.text })
                controller.enqueue({ type: 'text-end', id })
              } else if (part.type === 'tool-call') controller.enqueue(part)
            }
            controller.enqueue({
              type: 'finish',
              finishReason: response.finishReason,
              usage: response.usage
            })
            controller.close()
          }
        })
      }
    }
  }
}
