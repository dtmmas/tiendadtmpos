import dayjs from 'dayjs'

const SPANISH_MONTHS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
]

const ENGLISH_MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
}

function spanishDate(day: number, month: number, year?: string) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const monthName = SPANISH_MONTHS[month - 1]
  return year ? `${day} ${monthName} ${year}` : `${day} ${monthName}`
}

export const formatDate = (date: string | Date | number | undefined | null, format = 'DD/MM/YYYY') => {
  if (!date) return '-'
  return dayjs(date).format(format)
}

export function formatExpiryDate(value?: string | Date | null) {
  if (!value) return '-'
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return spanishDate(value.getDate(), value.getMonth() + 1, String(value.getFullYear())) || '-'
  }
  const text = String(value).trim()
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) {
    return spanishDate(Number(iso[3]), Number(iso[2]), iso[1]) || text
  }
  const dayMonthYear = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (dayMonthYear) {
    return spanishDate(Number(dayMonthYear[1]), Number(dayMonthYear[2]), dayMonthYear[3]) || text
  }
  const english = text.match(/^(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+)?([A-Za-z]{3})\s+(\d{1,2})(?:,?\s+(\d{4}))?/)
  if (english) {
    const formatted = spanishDate(Number(english[2]), ENGLISH_MONTHS[english[1].toLowerCase()] || 0, english[3])
    if (formatted) return formatted
  }
  return text
}

export const formatDateTime = (date: string | Date | number | undefined | null, format = 'DD/MM/YYYY HH:mm') => {
  if (!date) return '-'
  return dayjs(date).format(format)
}
