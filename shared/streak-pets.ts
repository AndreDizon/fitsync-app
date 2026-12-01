export const petIds = ['fire', 'nature', 'water'] as const
export type PetId = typeof petIds[number]
// Integer tenths keep 0.5 / 0.2 rewards exact (5 / 2 units respectively).
export type PetProgress = { level: number; points: number; hatchedOn: string }
export type PetLobby = { active: PetId | null; pets: Partial<Record<PetId, PetProgress>>; today: string; creditedThrough: string | null }
export const petCatalog = {
  fire: { name: 'Ember', element: 'Fire', description: 'A little spark with a big future.', stages: ['Ember', 'Flare', 'Blaze', 'Inferno'] },
  nature: { name: 'Sprout', element: 'Nature', description: 'Small steps. Steady growth.', stages: ['Sprout', 'Bloom', 'Grove', 'Evergreen'] },
  water: { name: 'Ripple', element: 'Water', description: 'Find your flow, one day at a time.', stages: ['Ripple', 'Splash', 'Tide', 'Ocean'] },
} as const
export function petStage(level: number) { return level >= 60 ? 4 : level >= 30 ? 3 : level >= 15 ? 2 : 1 }
export function canHatchPet(lobby: PetLobby) { return Object.values(lobby.pets).every(pet => pet && pet.level >= 100) }
export function petImage(id: PetId, level: number, still = false) { return '/mascot/pets/' + id + '-' + petStage(level) + (still ? '.png' : '.gif') }
export function isPetLobby(value: unknown): value is PetLobby {
 if (!value || typeof value !== 'object') return false
 const lobby = value as PetLobby
 if (!lobby.pets || typeof lobby.pets !== 'object' || Array.isArray(lobby.pets) || !/^\d{4}-\d{2}-\d{2}$/.test(lobby.today)) return false
 if (lobby.active !== null && (!petIds.includes(lobby.active) || !lobby.pets[lobby.active])) return false
 return Object.entries(lobby.pets).every(([id, pet]) => petIds.includes(id as PetId) && pet && Number.isSafeInteger(pet.points) && pet.points >= 0 && pet.level === 1 + Math.floor(pet.points / 10) && /^\d{4}-\d{2}-\d{2}$/.test(pet.hatchedOn))
}
