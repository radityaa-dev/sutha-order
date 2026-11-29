const INDONESIAN_PHONE_PATTERN = /^08\d{8,11}$/

export function normalizePhone(input: string): string {
  let phone = input.replace(/[\s()-]/g, '')
  if (phone.startsWith('+62')) {
    phone = phone.slice(3)
  } else if (phone.startsWith('62')) {
    phone = phone.slice(2)
  }
  return `0${phone.replace(/^0/, '')}`
}

export function isValidIndonesianPhone(input: string): boolean {
  return INDONESIAN_PHONE_PATTERN.test(normalizePhone(input))
}

export function maskPhone(input: string): string {
  return `********${input.slice(-4)}`
}
