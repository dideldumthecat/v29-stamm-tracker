/** What Chromium's `navigator.userAgentData` tells; the model and the platform version only after asking for them. */
export interface UserAgentData {
  brands?: { brand: string }[]
  platform?: string
  model?: string
  platformVersion?: string
  getHighEntropyValues?(hints: string[]): Promise<UserAgentData>
}

const MAX_LENGTH = 80

// Chromium names its brands; the order of the rules matters (Edge and Samsung Internet also say Chrome and Safari).
function browserOf(userAgent: string, brands: string[]): string | null {
  const names = brands.join(' ')
  if (/Microsoft Edge/.test(names) || /\bEdg(A|iOS)?\//.test(userAgent)) return 'Edge'
  if (/Samsung Internet/.test(names) || /SamsungBrowser\//.test(userAgent))
    return 'Samsung Internet'
  if (/Firefox\/|FxiOS\//.test(userAgent)) return 'Firefox'
  if (/Google Chrome/.test(names) || /Chrome\/|CriOS\//.test(userAgent)) return 'Chrome'
  if (/Safari\//.test(userAgent)) return 'Safari'
  return null
}

function systemOf(userAgent: string, data?: UserAgentData): string[] {
  // Chrome freezes model and version in the user agent ("Android 10; K"): the real ones come from userAgentData.
  if (data?.platform === 'Android') {
    const version = data.platformVersion?.split('.')[0]
    return [data.model || null, version ? `Android ${version}` : 'Android'].filter(
      (part): part is string => !!part,
    )
  }
  const ios = /\b(iPhone|iPad)\b.*? OS (\d+)_(\d+)/.exec(userAgent)
  if (ios) return [ios[1]!, `${ios[1] === 'iPad' ? 'iPadOS' : 'iOS'} ${ios[2]}.${ios[3]}`]
  return /Android/.test(userAgent) ? ['Android'] : []
}

/**
 * A readable name of the device for the administration ("SM-A515F, Android 13, Chrome", "iPhone, iOS 18.6, Safari"):
 * printable ASCII only (it travels as a header), at most 80 characters, empty if nothing is recognised.
 */
export function describeDevice(userAgent: string, data?: UserAgentData): string {
  return [
    ...systemOf(userAgent, data),
    browserOf(userAgent, data?.brands?.map((b) => b.brand) ?? []),
  ]
    .filter(Boolean)
    .join(', ')
    .replace(/[^\x20-\x7e]/g, '')
    .slice(0, MAX_LENGTH)
}

/** Asked once at the start. Without userAgentData, or if it does not answer within two seconds, the user agent alone. */
export async function loadDeviceLabel(): Promise<string> {
  const userAgent = navigator.userAgent
  const source = (navigator as { userAgentData?: UserAgentData }).userAgentData
  if (!source?.getHighEntropyValues) return describeDevice(userAgent)
  try {
    const values = await Promise.race([
      source.getHighEntropyValues(['model', 'platformVersion']),
      new Promise<never>((_, reject) => setTimeout(reject, 2000)),
    ])
    return describeDevice(userAgent, {
      brands: source.brands,
      platform: source.platform,
      ...values,
    })
  } catch {
    return describeDevice(userAgent)
  }
}
