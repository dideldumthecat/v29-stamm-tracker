import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import RejectedAlerts from '@/components/RejectedAlerts.vue'
import type { SyncResult } from '@/stores/timberItems'

const textOf = (rejected: SyncResult['rejected']) =>
  mount(RejectedAlerts, { props: { rejected } }).find('[role="alert"]').text().replace(/\s+/g, ' ')

describe('RejectedAlerts', () => {
  it('names the attribute and the stem', () => {
    expect(
      textOf([
        {
          reason: 'attribute_not_visible',
          attributeName: 'Holzart',
          tagNumber: '1555',
          isBeam: false,
        },
      ]),
    ).toBe(
      'Angabe „Holzart“ an Stamm 01555 wurde nicht übernommen: Dieses Merkmal ist für dich nicht freigegeben.',
    )
  })

  it('names a beam by its tag', () => {
    expect(
      textOf([
        {
          reason: 'attribute_not_visible',
          attributeName: 'Holzart',
          tagNumber: '789-A',
          isBeam: true,
        },
      ]),
    ).toContain('Angabe „Holzart“ an Balken 00789-A wurde')
  })

  it('leaves out "an …" for an item without a tag', () => {
    expect(
      textOf([
        {
          reason: 'attribute_not_visible',
          attributeName: 'Holzart',
          tagNumber: null,
          isBeam: false,
        },
      ]),
    ).toBe(
      'Angabe „Holzart“ wurde nicht übernommen: Dieses Merkmal ist für dich nicht freigegeben.',
    )
  })
})
