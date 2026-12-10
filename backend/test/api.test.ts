import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { createApp } from '../src/app.js'
import { AiError, createGlmGenerator } from '../src/glm.js'
import { approximateRange, type Generator } from '../src/summary.js'

const fixture = {
  treatment: { type: 'surgery', startedOn: '2026-04-01', completedOn: '2026-04-12', note: '' },
  symptoms: [{ id: 's1', name: '咳嗽', startedOn: '2026-08-12', startedOnApprox: null, trend: 'worse', note: '近一周更频繁。' }],
  reports: [{ id: 'r1', examinedOn: '2026-05-20', conclusion: '术后改变。' }],
}

const generator: Generator = async () => ({
  sections: {
    treatment: '2026-04-01 开始手术治疗，2026-04-12 结束。',
    symptoms: '2026-08-12 记录咳嗽，比之前加重。',
    reports: '2026-05-20 的 CT 报告结论为术后改变。',
  },
  discussionQuestions: [{ question: '近期咳嗽变化需要补充哪些信息？', sourceRefs: ['s1'] }],
  missingInformation: ['咳嗽出现的频率是否清楚？'],
})

async function withServer(ai: Generator | null, run: (base: string) => Promise<void>, requestsPerHour = 30) {
  const server = createApp({ generator: ai, allowedOrigins: ['http://localhost:5173'], requestsPerHour }).listen(0, '127.0.0.1')
  try {
    if (!server.listening) await once(server, 'listening')
    const address = server.address() as AddressInfo
    await run(`http://127.0.0.1:${address.port}`)
  } finally { await new Promise<void>(resolve => server.close(() => resolve())) }
}

const post = (base: string, body: unknown) => fetch(`${base}/api/followup/generate-summary`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})

test('relative date range crosses year boundary correctly', () => {
  assert.deepEqual(approximateRange('2026-01-02', 'last_week'), {
    label: '治疗开始前近一周（2025-12-26 至 2026-01-01）',
    from: '2025-12-26', through: '2026-01-01',
  })
})

test('health returns Result without AI key', async () => {
  await withServer(null, async base => {
    const response = await fetch(`${base}/api/system/health`)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { code: '200', msg: '', data: { status: 'ok', service: 'followup-api', version: 'v1' } })
  })
})

test('valid request returns grounded timeline and Result', async () => {
  await withServer(generator, async base => {
    const response = await post(base, fixture)
    const result = await response.json()
    assert.equal(response.status, 200)
    assert.equal(result.code, '200')
    assert.deepEqual(result.data.summarySections.map((section: { key: string }) => section.key), ['treatment', 'symptoms', 'reports'])
    assert.match(result.data.summary, /治疗背景：/)
    assert.equal(result.data.timeline.length, 4)
    assert.deepEqual(result.data.timeline.map((item: { sourceRefs: string[] }) => item.sourceRefs[0]), ['treatment', 'treatment', 'r1', 's1'])
    assert.match(result.data.notice, /不提供诊断/)
  })
})

test('approximate week is anchored before treatment start without inventing an exact onset', async () => {
  await withServer(generator, async base => {
    const body = { ...fixture, symptoms: [{ ...fixture.symptoms[0], startedOn: null, startedOnApprox: 'last_week' }] }
    const response = await post(base, body)
    const result = await response.json()
    assert.equal(response.status, 200)
    const symptom = result.data.timeline.find((item: { sourceRefs: string[] }) => item.sourceRefs.includes('s1'))
    assert.equal(symptom.date, null)
    assert.equal(symptom.dateLabel, '治疗开始前近一周（2026-03-25 至 2026-03-31）')
  })
})

test('exact and approximate onset cannot be submitted together', async () => {
  await withServer(generator, async base => {
    const body = { ...fixture, symptoms: [{ ...fixture.symptoms[0], startedOnApprox: 'last_week' }] }
    const response = await post(base, body)
    assert.equal(response.status, 400)
  })
})

test('treatment start must not follow treatment end', async () => {
  await withServer(generator, async base => {
    const body = { ...fixture, treatment: { ...fixture.treatment, startedOn: '2026-04-13' } }
    const response = await post(base, body)
    assert.equal(response.status, 400)
  })
})

test('invalid input is rejected before calling AI', async () => {
  let called = false
  await withServer(async () => { called = true; return generator(fixture as never) }, async base => {
    const response = await post(base, { ...fixture, symptoms: [], reports: [] })
    assert.equal(response.status, 400)
    assert.deepEqual(Object.keys(await response.json()), ['code', 'msg', 'data'])
    assert.equal(called, false)
  })
})

test('model references outside the request are rejected', async () => {
  await withServer(async () => ({ ...(await generator(fixture as never)), discussionQuestions: [{ question: '问题？', sourceRefs: ['made-up'] }] }), async base => {
    const response = await post(base, fixture)
    assert.equal(response.status, 502)
    assert.deepEqual(await response.json(), { code: '502', msg: '生成结果无法使用，请重试。', data: '' })
  })
})

test('summary omits absent report section and rejects invented report text', async () => {
  const input = { ...fixture, reports: [] }
  const noReportGenerator: Generator = async () => {
    const generated = await generator(fixture as never)
    return { ...generated, sections: { ...generated.sections, reports: null } }
  }
  await withServer(noReportGenerator, async base => {
    const response = await post(base, input)
    const result = await response.json()
    assert.equal(response.status, 200)
    assert.deepEqual(result.data.summarySections.map((section: { key: string }) => section.key), ['treatment', 'symptoms'])
    assert.doesNotMatch(result.data.summary, /复查报告：/)
  })
  await withServer(generator, async base => {
    const response = await post(base, input)
    assert.equal(response.status, 502)
  })
})

test('missing AI configuration returns 503 with Result', async () => {
  await withServer(null, async base => {
    const response = await post(base, fixture)
    assert.equal(response.status, 503)
    assert.equal((await response.json()).code, '503')
  })
})

test('valid generation requests are limited per client without blocking health checks', async () => {
  await withServer(generator, async base => {
    assert.equal((await post(base, fixture)).status, 200)
    assert.equal((await post(base, fixture)).status, 200)
    const limited = await post(base, fixture)
    assert.equal(limited.status, 429)
    assert.deepEqual(await limited.json(), { code: '429', msg: '请求过于频繁，请稍后重试。', data: '' })
    assert.equal((await fetch(`${base}/api/system/health`)).status, 200)
  }, 2)
})

test('malformed JSON returns 400 with Result', async () => {
  await withServer(generator, async base => {
    const response = await fetch(`${base}/api/followup/generate-summary`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' })
    assert.equal(response.status, 400)
    assert.equal((await response.json()).data, '')
  })
})

test('GLM request uses Zhipu chat completions with structured JSON output', async () => {
  let called = false
  const fakeFetch: typeof fetch = async (url, options) => {
    called = true
    assert.equal(url, 'https://open.bigmodel.cn/api/paas/v4/chat/completions')
    assert.equal(options?.method, 'POST')
    assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer test-key')
    const body = JSON.parse(String(options?.body))
    assert.equal(body.model, 'glm-5.3-flash')
    assert.deepEqual(body.response_format, { type: 'json_object' })
    assert.equal(body.stream, false)
    assert.equal(body.temperature, 1)
    assert.equal('max_tokens' in body, false)
    assert.equal(body.messages[0].role, 'system')
    assert.equal(body.messages[1].role, 'user')
    assert.equal(JSON.parse(body.messages[1].content).input.treatment.startedOn, fixture.treatment.startedOn)
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
      sections: { treatment: '手术治疗。', symptoms: '有咳嗽。', reports: 'CT 报告结论为术后改变。' },
      discussionQuestions: [], missingInformation: [],
    }) } }] }), { status: 200 })
  }
  const generate = createGlmGenerator('test-key', undefined, fakeFetch)
  assert.ok(generate)
  assert.equal((await generate(fixture as never)).sections.treatment, '手术治疗。')
  assert.equal(called, true)
})

test('GLM upstream rate limit is classified without exposing provider response', async () => {
  const fakeFetch: typeof fetch = async () => new Response('{"error":{"message":"private details"}}', { status: 429 })
  const generate = createGlmGenerator('test-key', undefined, fakeFetch)
  assert.ok(generate)
  await assert.rejects(generate(fixture as never), error => error instanceof AiError && error.kind === 'rate-limited')
})

test('GLM missing message content is rejected', async () => {
  const fakeFetch: typeof fetch = async () => new Response('{"choices":[{"message":{}}]}', { status: 200 })
  const generate = createGlmGenerator('test-key', undefined, fakeFetch)
  assert.ok(generate)
  await assert.rejects(generate(fixture as never), error => error instanceof AiError && error.kind === 'bad-response')
})
