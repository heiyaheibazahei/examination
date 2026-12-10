import { generatedSchema, type GeneratedContent, type SummaryData, type SummaryRequest, type TimelineItem } from './types.js'

export const NOTICE = '本工具仅帮助整理复诊信息，不提供诊断、风险预测或治疗建议。请核对原始记录，并与医疗团队讨论。'

const treatmentLabels = { surgery: '手术治疗', radiotherapy: '放射治疗', combined: '手术与放疗', other: '其他治疗' }
const trendLabels = { new: '新出现', worse: '加重', same: '无明显变化', better: '减轻', unknown: '变化不清楚' }
const approxOptions = {
  last_3_days: { label: '近三天', days: 3 },
  last_week: { label: '近一周', days: 7 },
  last_2_weeks: { label: '近两周', days: 14 },
  last_30_days: { label: '近三十天', days: 30 },
} as const

export function approximateRange(treatmentStartedOn: string, key: keyof typeof approxOptions) {
  const anchor = new Date(`${treatmentStartedOn}T00:00:00Z`)
  const option = approxOptions[key]
  const shift = (days: number) => {
    const date = new Date(anchor)
    date.setUTCDate(date.getUTCDate() - days)
    return date.toISOString().slice(0, 10)
  }
  const from = shift(option.days)
  const through = shift(1)
  return { label: `治疗开始前${option.label}（${from} 至 ${through}）`, from, through }
}

export function makeTimeline(input: SummaryRequest): TimelineItem[] {
  const items: Array<TimelineItem & { sortDate: string | null }> = [
    { date: input.treatment.startedOn, sortDate: input.treatment.startedOn, text: `开始${treatmentLabels[input.treatment.type]}。`, sourceRefs: ['treatment'] },
    { date: input.treatment.completedOn, sortDate: input.treatment.completedOn, text: `完成${treatmentLabels[input.treatment.type]}。${input.treatment.note}`.trim(), sourceRefs: ['treatment'] },
    ...input.symptoms.map(item => {
      const range = item.startedOnApprox ? approximateRange(input.treatment.startedOn, item.startedOnApprox) : null
      return {
        date: item.startedOn,
        dateLabel: range?.label,
        sortDate: item.startedOn || range?.from || null,
        text: `用户记录${item.name}，变化趋势：${trendLabels[item.trend]}。${item.note}`.trim(),
        sourceRefs: [item.id],
      }
    }),
    ...input.reports.map(item => ({ date: item.examinedOn, sortDate: item.examinedOn, text: `报告结论：${item.conclusion}`, sourceRefs: [item.id] })),
  ]
  return items.sort((a, b) => a.sortDate === null ? 1 : b.sortDate === null ? -1 : a.sortDate.localeCompare(b.sortDate))
    .map(({ sortDate: _sortDate, ...item }) => item)
}

export function validateGenerated(raw: unknown, input: SummaryRequest): SummaryData | null {
  const parsed = generatedSchema.safeParse(raw)
  if (!parsed.success) return null
  const { sections, ...generated } = parsed.data
  if ((sections.symptoms === null) !== (input.symptoms.length === 0)) return null
  if ((sections.reports === null) !== (input.reports.length === 0)) return null
  const allowed = new Set(['treatment', ...input.symptoms.map(item => item.id), ...input.reports.map(item => item.id)])
  if (parsed.data.discussionQuestions.some(item => item.sourceRefs.some(ref => !allowed.has(ref)))) return null
  const summarySections: SummaryData['summarySections'] = [
    { key: 'treatment', title: '治疗背景', text: sections.treatment },
    ...(sections.symptoms === null ? [] : [{ key: 'symptoms' as const, title: '症状变化', text: sections.symptoms }]),
    ...(sections.reports === null ? [] : [{ key: 'reports' as const, title: '复查报告', text: sections.reports }]),
  ]
  const summary = summarySections.map(section => `${section.title}：${section.text}`).join('\n')
  return { ...generated, summary, summarySections, timeline: makeTimeline(input), notice: NOTICE }
}

export type Generator = (input: SummaryRequest) => Promise<GeneratedContent>
