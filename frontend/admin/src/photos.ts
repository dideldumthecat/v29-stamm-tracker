import { reactive } from 'vue'
import { compressPhoto } from '@v29/shared/photo'

import { request } from '@/api/client'

// Counts up when a photo is replaced, so that every image showing it loads the new file at once.
const revisions = reactive(new Map<string, number>())

// The query is there from the start: browsers that still hold a file as "immutable" do so under the address without it.
export const photoUrl = (id: string) => `/api/photos/${id}?r=${revisions.get(id) ?? 0}`

export async function replacePhoto(id: string, file: File) {
  const body = new FormData()
  body.set('file', await compressPhoto(file), 'photo.jpg')
  await request('POST', `admin/photos/${id}`, body)
  revisions.set(id, Date.now())
}

export const deletePhoto = (id: string) => request('DELETE', `admin/photos/${id}`)
