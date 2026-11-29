/**
 * Ready-made trackers for the gallery in «Уход». Wording stays neutral where
 * the evidence is thin: these are things worth watching, not proven causes.
 */
import type { SkinTrackerInsert } from '@/lib/db.types'
import { shiftISO, type ISODate } from './dates'
import { newId, toJson, type ConfigByKind, type Schedule, type TrackerKind } from './trackers'

/** Step schedule in a template; `every` is anchored relative to the day it is added. */
type StepSpec = string | [string, { weekdays: number[] } | { every: number; offset: number }]

type Spec =
  | { kind: 'routine'; schedule?: Schedule; steps: StepSpec[] }
  | { kind: 'check' }
  | { kind: 'number'; unit: string; step: number; target?: number }
  | { kind: 'scale'; low: string; high: string }
  | { kind: 'choice'; options: string[] }
  | { kind: 'last_time'; interval: number | null; action: string }

export type Template = Spec & { key: string; name: string; emoji: string; why?: string }

export interface TemplateGroup {
  title: string
  items: Template[]
}

export const TEMPLATE_GROUPS: TemplateGroup[] = [
  {
    title: 'Рутины',
    items: [
      { key: 'morning', kind: 'routine', name: 'Утро', emoji: '☀️', steps: ['Мягкое умывание', 'Увлажняющий крем', 'SPF'] },
      { key: 'evening', kind: 'routine', name: 'Вечер', emoji: '🌙', steps: ['Мягкое умывание', 'Увлажняющий крем'] },
      {
        key: 'cycling',
        kind: 'routine',
        name: 'Вечер: скин-сайклинг',
        emoji: '🌗',
        why: 'Цикл из 4 ночей: кислота → ретиноид → две ночи восстановления',
        steps: ['Мягкое умывание', ['Кислота', { every: 4, offset: 0 }], ['Ретиноид', { every: 4, offset: 1 }], 'Увлажняющий крем'],
      },
      {
        key: 'gym',
        kind: 'routine',
        name: 'После спорта',
        emoji: '🏋️',
        schedule: { type: 'weekdays', days: [1, 3, 5] },
        why: 'Пот под одеждой и экипировкой — умыться сразу',
        steps: ['Умыться сразу', 'Сменить потную одежду'],
      },
      {
        key: 'shave',
        kind: 'routine',
        name: 'Бритьё',
        emoji: '🪒',
        schedule: { type: 'weekdays', days: [1, 4] },
        why: 'Меньше проходов лезвием — меньше раздражения',
        steps: ['Умыться тёплой водой', 'Гель для бритья', 'Брить по росту волос', 'Успокаивающий крем'],
      },
    ],
  },
  {
    title: 'Кожа сегодня',
    items: [
      { key: 'irritation', kind: 'choice', name: 'Как кожа переносит', emoji: '🌡️', options: ['Сухость', 'Жжение', 'Шелушение', 'Покраснение', 'Зуд'], why: 'Видно, как кожа переносит средство' },
      { key: 'skin', kind: 'scale', name: 'Кожа в целом', emoji: '✨', low: 'плохо', high: 'отлично' },
      { key: 'oil', kind: 'scale', name: 'Жирность', emoji: '💧', low: 'сухо', high: 'блестит' },
      { key: 'new-spots', kind: 'number', name: 'Новые прыщи', emoji: '🔴', unit: 'шт', step: 1 },
      { key: 'picking', kind: 'check', name: 'Трогал или давил', emoji: '✋', why: 'Выдавливание повышает риск рубцов' },
    ],
  },
  {
    title: 'Образ жизни',
    items: [
      { key: 'sleep', kind: 'number', name: 'Сон', emoji: '😴', unit: 'ч', step: 0.5, target: 8, why: 'Связь сна и стресса с акне видна в наблюдениях; причинность не доказана' },
      { key: 'stress', kind: 'scale', name: 'Стресс', emoji: '😣', low: 'спокойно', high: 'на пределе', why: 'У студентов в сессию акне в среднем хуже' },
      { key: 'water', kind: 'number', name: 'Вода', emoji: '🥤', unit: 'стак.', step: 1, target: 8 },
      { key: 'sweat', kind: 'check', name: 'Сильно потел', emoji: '🏃' },
      { key: 'alcohol', kind: 'number', name: 'Алкоголь', emoji: '🍷', unit: 'порц.', step: 1 },
    ],
  },
  {
    title: 'Еда',
    items: [
      {
        key: 'food',
        kind: 'choice',
        name: 'Еда',
        emoji: '🍽️',
        options: ['Сладкое', 'Белый хлеб, выпечка', 'Фастфуд', 'Молочка', 'Шоколад'],
        why: 'Высокий гликемический индекс — умеренная связь с акне; по молочке данные противоречивы',
      },
    ],
  },
  {
    title: 'Солнце и трение',
    items: [
      { key: 'spf', kind: 'check', name: 'SPF', emoji: '🧴' },
      { key: 'sun', kind: 'check', name: 'Долго на солнце', emoji: '🌞' },
      { key: 'helmet', kind: 'check', name: 'Шлем, кепка, ремешок', emoji: '🪖', why: 'Трение и давление провоцируют высыпания в местах контакта' },
      { key: 'hair', kind: 'check', name: 'Воск или помада для волос', emoji: '💈', why: 'Дают высыпания у линии роста волос; после отмены проходят за 4–6 недель' },
    ],
  },
  {
    title: 'Последний раз',
    items: [
      { key: 'pillow', kind: 'last_time', name: 'Наволочка', emoji: '🛏️', interval: 7, action: 'Поменял', why: 'Данных мало, но проверить дёшево' },
      { key: 'towel', kind: 'last_time', name: 'Полотенце', emoji: '🧺', interval: 3, action: 'Поменял' },
      { key: 'razor', kind: 'last_time', name: 'Лезвие бритвы', emoji: '🪒', interval: 10, action: 'Поменял' },
      { key: 'sheets', kind: 'last_time', name: 'Постельное бельё', emoji: '🛌', interval: 14, action: 'Поменял' },
      { key: 'phone', kind: 'last_time', name: 'Протёр телефон', emoji: '📱', interval: 7, action: 'Протёр' },
      { key: 'helmet-wash', kind: 'last_time', name: 'Постирал подкладку шлема', emoji: '🪖', interval: 14, action: 'Постирал' },
      { key: 'led', kind: 'last_time', name: 'LED', emoji: '💡', interval: null, action: 'Был сеанс' },
      { key: 'jar', kind: 'last_time', name: 'Открыл новую банку крема', emoji: '🫙', interval: 180, action: 'Открыл', why: 'Чтобы помнить, когда открыта банка' },
      { key: 'derm', kind: 'last_time', name: 'Дерматолог', emoji: '🩺', interval: null, action: 'Был на приёме' },
    ],
  },
]

export const ALL_TEMPLATES: Template[] = TEMPLATE_GROUPS.flatMap((g) => g.items)
export const templateByKey = (key: string) => ALL_TEMPLATES.find((t) => t.key === key)

function stepSchedule(spec: StepSpec, today: ISODate): Schedule | null {
  if (typeof spec === 'string') return null
  const s = spec[1]
  if ('weekdays' in s) return { type: 'weekdays', days: s.weekdays }
  return { type: 'every', n: s.every, from: shiftISO(today, s.offset) }
}

export function templateConfig(t: Template, today: ISODate): ConfigByKind[TrackerKind] {
  switch (t.kind) {
    case 'routine':
      return {
        schedule: t.schedule ?? { type: 'daily' },
        steps: t.steps.map((s) => ({ id: newId(), name: typeof s === 'string' ? s : s[0], schedule: stepSchedule(s, today) })),
      }
    case 'check':
      return {}
    case 'number':
      return { unit: t.unit, step: t.step, target: t.target ?? null }
    case 'scale':
      return { low: t.low, high: t.high }
    case 'choice':
      return { options: t.options.map((label) => ({ id: newId(), label })) }
    case 'last_time':
      return { action: t.action }
  }
}

/** A new skin_trackers row from a template, with fresh step/option ids. */
export function fromTemplate(t: Template, today: ISODate, sortOrder: number): SkinTrackerInsert {
  return {
    kind: t.kind,
    name: t.name,
    emoji: t.emoji,
    interval_days: t.kind === 'last_time' ? t.interval : null,
    config: toJson(templateConfig(t, today)),
    sort_order: sortOrder,
  }
}

/** One-tap starter set for an empty Today screen. */
export const STARTER_KEYS = ['morning', 'evening', 'irritation'] as const
