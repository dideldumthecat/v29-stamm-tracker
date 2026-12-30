// The entries of the header, shared by the desktop header and the mobile menu.

// Only pages that exist, one line each, in the order of the design: Dashboard, Aktivität, Stämme, Balken, Merkmale, Nutzer.
export const navigation = [
  { label: 'Dashboard', to: { name: 'dashboard' } },
  { label: 'Aktivität', to: { name: 'activity' } },
  { label: 'Polter', to: { name: 'piles' } },
  { label: 'Stämme', to: { name: 'stems' } },
  { label: 'Balken', to: { name: 'beams' } },
]

// The pages of the administration of the system, for signed-in users only.
export const settingsPages = [
  { label: 'Nutzer', to: { name: 'users' } },
  { label: 'Gruppen', to: { name: 'groups' } },
  { label: 'Merkmale', to: { name: 'attributes' } },
  { label: 'Polter', to: { name: 'pileData' } },
]
