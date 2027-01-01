// The longest edge of a stored photo (decided with V29).
export const PHOTO_MAX_EDGE = 4032
// Apple's JPEG encoder (every browser on iOS/iPadOS, Safari on the Mac) has its own quality scale: 0.6 there gives
// about the same visual level as 0.85 elsewhere.
export const PHOTO_QUALITY_APPLE = 0.6
export const PHOTO_QUALITY_DEFAULT = 0.85

/** Size that fits the longest edge into `maxEdge`, keeping the ratio. Never scales up. */
export function fitWithin(width: number, height: number, maxEdge = PHOTO_MAX_EDGE) {
  const scale = Math.min(1, maxEdge / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/**
 * JPEG quality for the encoder behind the user agent. WebKit on iOS is the only engine here that uses Apple's
 * encoder (all iOS browsers, Safari on the Mac, iPad in desktop mode); Chrome-based browsers also say "AppleWebKit".
 */
export function photoQuality(userAgent: string): number {
  const apple = /AppleWebKit/.test(userAgent) && !/Chrome|Chromium|Android/.test(userAgent)
  return apple ? PHOTO_QUALITY_APPLE : PHOTO_QUALITY_DEFAULT
}

/**
 * The camera's file as the JPEG that gets stored and uploaded: orientation applied, longest edge at most
 * PHOTO_MAX_EDGE, no EXIF (the canvas drops it). The server stores the file unchanged, so this is the only compression.
 */
export async function compressPhoto(file: Blob): Promise<Blob> {
  // Without "from-image" some browsers ignore the EXIF rotation and the photo ends up sideways.
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Photo could not be encoded'))),
        'image/jpeg',
        photoQuality(navigator.userAgent),
      ),
    )
  } finally {
    bitmap.close()
  }
}
