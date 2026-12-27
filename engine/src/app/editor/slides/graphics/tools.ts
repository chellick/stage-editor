export const artTools=['qr','tex','trace','pattern','mesh'] as const
export const texKeywords=['tex','latex','equation','formula','math','формула','уравнение','математика']
export type ArtTool=typeof artTools[number]
export function isArtTool(id:string):id is ArtTool{return artTools.some(key=>key===id)}
