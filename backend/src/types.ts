import { z } from 'zod'

const dateSchema = z.iso.date()
const text = (max: number) => z.string().trim().max(max)
const id = z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/)

const symptomSchema = z.strictObject({
  id,
  name: z.string().trim().min(1).max(80),
  startedOn: dateSchema.nullable(),
  startedOnApprox: z.enum(['last_3_days', 'last_week', 'last_2_weeks', 'last_30_days']).nullable(),
  trend: z.enum(['new', 'worse', 'same', 'better', 'unknown']),
  note: text(500).optional().default(''),
})

const reportSchema = z.strictObject({
  id,
  examinedOn: dateSchema,
  conclusion: z.string().trim().min(1).max(4000),
})

export const requestSchema = z.strictObject({
  treatment: z.strictObject({
    type: z.enum(['surgery', 'radiotherapy', 'combined', 'other']),
    startedOn: dateSchema,
    completedOn: dateSchema,
    note: text(500).optional().default(''),
  }),
  symptoms: z.array(symptomSchema).max(10),
  reports: z.array(reportSchema).max(2),
}).superRefine((value, context) => {
  if (!value.symptoms.length && !value.reports.length) {
    context.addIssue({ code: 'custom', path: ['symptoms'], message: '请至少添加一条症状或一份报告。' })
  }
  if (value.treatment.startedOn > value.treatment.completedOn) {
    context.addIssue({ code: 'custom', path: ['treatment', 'completedOn'], message: '治疗结束日期不能早于开始日期。' })
  }
  value.symptoms.forEach((item, index) => {
    if (item.startedOn && item.startedOnApprox) context.addIssue({ code: 'custom', path: ['symptoms', index, 'startedOnApprox'], message: '精确日期与模糊日期只能选择一种。' })
  })
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const dates = [
    { path: ['treatment', 'startedOn'], date: value.treatment.startedOn },
    { path: ['treatment', 'completedOn'], date: value.treatment.completedOn },
    ...value.symptoms.map((item, index) => ({ path: ['symptoms', index, 'startedOn'], date: item.startedOn })),
    ...value.reports.map((item, index) => ({ path: ['reports', index, 'examinedOn'], date: item.examinedOn })),
  ]
  for (const item of dates) {
    if (item.date && item.date > today) context.addIssue({ code: 'custom', path: item.path, message: '日期不能晚于今天。' })
  }
  const ids = new Set<string>()
  for (const [index, item] of [...value.symptoms, ...value.reports].entries()) {
    if (ids.has(item.id)) context.addIssue({ code: 'custom', path: [index < value.symptoms.length ? 'symptoms' : 'reports', index < value.symptoms.length ? index : index - value.symptoms.length, 'id'], message: '记录 ID 不能重复。' })
    ids.add(item.id)
  }
  const identifyingPatterns = [/\b\d{17}[\dXx]\b/, /\b1[3-9]\d{9}\b/, /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/]
  value.reports.forEach((report, index) => {
    if (identifyingPatterns.some(pattern => pattern.test(report.conclusion))) {
      context.addIssue({ code: 'custom', path: ['reports', index, 'conclusion'], message: '报告文字可能包含身份证号、手机号或邮箱，请删除后重试。' })
    }
  })
})

export type SummaryRequest = z.infer<typeof requestSchema>

export const generatedSchema = z.strictObject({
  sections: z.strictObject({
    treatment: z.string().trim().min(1).max(500),
    symptoms: z.string().trim().min(1).max(1200).nullable(),
    reports: z.string().trim().min(1).max(1000).nullable(),
  }),
  discussionQuestions: z.array(z.strictObject({
    question: z.string().trim().min(1).max(300),
    sourceRefs: z.array(id).min(1).max(12),
  })).max(8),
  missingInformation: z.array(z.string().trim().min(1).max(300)).max(8),
})

export type GeneratedContent = z.infer<typeof generatedSchema>
export type TimelineItem = { date: string | null; dateLabel?: string; text: string; sourceRefs: string[] }
export type SummarySection = { key: 'treatment' | 'symptoms' | 'reports'; title: string; text: string }
export type SummaryData = Omit<GeneratedContent, 'sections'> & { summary: string; summarySections: SummarySection[]; timeline: TimelineItem[]; notice: string }
export type Result<T> = { code: string; msg: string; data: T | '' }
