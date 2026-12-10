import express, { type ErrorRequestHandler, type RequestHandler } from 'express'
import cors from 'cors'
import { ZodError } from 'zod'
import { AiError } from './glm.js'
import { requestSchema, type Result, type SummaryData } from './types.js'
import { validateGenerated, type Generator } from './summary.js'

type Options = { generator: Generator | null; allowedOrigins: string[]; timeoutMs?: number; requestsPerHour?: number }
const ok = <T>(data: T): Result<T> => ({ code: '200', msg: '', data })
const fail = (code: number, msg: string): Result<never> => ({ code: String(code), msg, data: '' })

function validationMessage(error: ZodError): string {
  const issue = error.issues[0]
  if (!issue) return '请检查填写内容后重试。'
  const field = issue.path.map((part, index) => typeof part === 'number' ? `[${part}]` : index ? `.${String(part)}` : String(part)).join('').replace(/\.\[/g, '[')
  return `${field || '请求内容'}：${issue.message}`
}

export function createApp({ generator, allowedOrigins, timeoutMs = 125_000, requestsPerHour = 30 }: Options) {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  const requestCounts = new Map<string, { count: number; resetAt: number }>()
  app.use(cors({ origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)) }))
  app.use(express.json({ limit: '20kb', strict: true }))

  app.get('/api/system/health', (_request, response) => {
    response.json(ok({ status: 'ok', service: 'followup-api', version: 'v1' }))
  })

  const generate: RequestHandler = async (request, response) => {
    const parsed = requestSchema.safeParse(request.body)
    if (!parsed.success) { response.status(400).json(fail(400, validationMessage(parsed.error))); return }
    if (!generator) { response.status(503).json(fail(503, 'AI 服务暂时不可用，请稍后重试。')); return }
    const now = Date.now()
    if (requestCounts.size > 1000) {
      for (const [ip, entry] of requestCounts) if (entry.resetAt <= now) requestCounts.delete(ip)
    }
    const ip = request.ip || request.socket.remoteAddress || 'unknown'
    const previous = requestCounts.get(ip)
    const entry = previous && previous.resetAt > now ? previous : { count: 0, resetAt: now + 60 * 60 * 1000 }
    if (entry.count >= requestsPerHour || (requestCounts.size >= 10_000 && !previous)) {
      response.status(429).json(fail(429, '请求过于频繁，请稍后重试。')); return
    }
    entry.count += 1
    requestCounts.set(ip, entry)

    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const generated = await Promise.race([
        generator(parsed.data),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new AiError('timeout')), timeoutMs) }),
      ])
      const data: SummaryData | null = validateGenerated(generated, parsed.data)
      if (!data) { response.status(502).json(fail(502, '生成结果无法使用，请重试。')); return }
      response.json(ok(data))
    } catch (error) {
      if (error instanceof AiError) {
        const details = {
          'rate-limited': [429, '请求过于频繁，请稍后重试。'],
          'bad-response': [502, '生成结果无法使用，请重试。'],
          unavailable: [503, 'AI 服务暂时不可用，请稍后重试。'],
          timeout: [504, '生成等待超时，请重试。'],
        } as const
        const [code, msg] = details[error.kind]
        response.status(code).json(fail(code, msg))
      } else response.status(500).json(fail(500, '服务暂时出现问题，请稍后重试。'))
    } finally { if (timer) clearTimeout(timer) }
  }
  app.post('/api/followup/generate-summary', generate)

  app.use((_request, response) => { response.status(404).json(fail(404, '接口不存在。')) })

  const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
    const details = error as { type?: string; status?: number }
    if (details.type === 'entity.too.large') { response.status(413).json(fail(413, '填写内容过长，请精简后重试。')); return }
    if (details.type === 'entity.parse.failed' || details.status === 400) { response.status(400).json(fail(400, '请求内容不是合法 JSON。')); return }
    response.status(500).json(fail(500, '服务暂时出现问题，请稍后重试。'))
  }
  app.use(errorHandler)
  return app
}
