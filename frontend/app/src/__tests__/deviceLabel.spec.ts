import { afterEach, describe, expect, it, vi } from 'vitest'
import { describeDevice, loadDeviceLabel } from '@/utils/deviceLabel'

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1'
const IPAD =
  'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1'
// Chrome freezes model and version in the user agent
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
const ANDROID_EDGE = `${ANDROID_CHROME} EdgA/126.0.0.0`
const ANDROID_SAMSUNG =
  'Mozilla/5.0 (Linux; Android 13; SM-A515F) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36'
const ANDROID_FIREFOX = 'Mozilla/5.0 (Android 13; Mobile; rv:128.0) Gecko/128.0 Firefox/128.0'

describe('describeDevice', () => {
  it('names iPhone and iPad with the system version and the browser from the user agent', () => {
    expect(describeDevice(IPHONE)).toBe('iPhone, iOS 18.6, Safari')
    expect(describeDevice(IPAD)).toBe('iPad, iPadOS 17.5, Chrome')
  })

  it('knows only "Android" from the user agent, with the browser', () => {
    expect(describeDevice(ANDROID_CHROME)).toBe('Android, Chrome')
    expect(describeDevice(ANDROID_EDGE)).toBe('Android, Edge')
    expect(describeDevice(ANDROID_SAMSUNG)).toBe('Android, Samsung Internet')
    expect(describeDevice(ANDROID_FIREFOX)).toBe('Android, Firefox')
  })

  it('takes model and real Android version from userAgentData', () => {
    const data = {
      platform: 'Android',
      model: 'SM-A515F',
      platformVersion: '13.0.0',
      brands: [{ brand: 'Chromium' }, { brand: 'Google Chrome' }],
    }

    expect(describeDevice(ANDROID_CHROME, data)).toBe('SM-A515F, Android 13, Chrome')
    expect(describeDevice(ANDROID_EDGE, { ...data, brands: [{ brand: 'Microsoft Edge' }] })).toBe(
      'SM-A515F, Android 13, Edge',
    )
    expect(describeDevice(ANDROID_CHROME, { ...data, model: '' })).toBe('Android 13, Chrome')
    expect(describeDevice(ANDROID_CHROME, { ...data, platformVersion: undefined })).toBe(
      'SM-A515F, Android, Chrome',
    )
  })

  it('keeps to printable ASCII and 80 characters, and is empty for what it does not know', () => {
    expect(describeDevice(ANDROID_CHROME, { platform: 'Android', model: 'Gerät Ünï-X' })).toBe(
      'Gert n-X, Android, Chrome',
    )
    expect(
      describeDevice(ANDROID_CHROME, { platform: 'Android', model: 'M'.repeat(200) }),
    ).toHaveLength(80)
    expect(describeDevice('curl/8.0')).toBe('')
  })
})

describe('loadDeviceLabel', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function stubNavigator(userAgentData: unknown, userAgent = ANDROID_CHROME) {
    vi.stubGlobal('navigator', { userAgent, userAgentData })
  }

  it('asks Chromium for model and platform version', async () => {
    const getHighEntropyValues = vi.fn(async () => ({
      model: 'SM-A515F',
      platformVersion: '13.0.0',
    }))
    stubNavigator({
      platform: 'Android',
      brands: [{ brand: 'Google Chrome' }],
      getHighEntropyValues,
    })

    expect(await loadDeviceLabel()).toBe('SM-A515F, Android 13, Chrome')
    expect(getHighEntropyValues).toHaveBeenCalledWith(['model', 'platformVersion'])
  })

  it('falls back to the user agent without userAgentData and when the question fails', async () => {
    stubNavigator(undefined, IPHONE)
    expect(await loadDeviceLabel()).toBe('iPhone, iOS 18.6, Safari')

    stubNavigator({
      platform: 'Android',
      getHighEntropyValues: vi.fn(async () => {
        throw new Error('denied')
      }),
    })
    expect(await loadDeviceLabel()).toBe('Android, Chrome')
  })
})
