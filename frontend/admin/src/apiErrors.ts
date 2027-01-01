/** "field → message" of a 422; the first message of a field counts. */
export function errorsOf(body: unknown): Record<string, string> {
  const list = (body as { errors?: { field: string; message: string }[] } | undefined)?.errors
  const errors: Record<string, string> = {}
  for (const { field, message } of Array.isArray(list) ? list : []) errors[field] ??= message
  return errors
}

/** The text for a 429: too many requests of a visitor in a short time. */
export const TOO_MANY_REQUESTS = 'Zu viele Anfragen in kurzer Zeit. Bitte einen Moment warten.'
