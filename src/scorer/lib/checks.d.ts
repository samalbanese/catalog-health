// Listing Quality Scorer 037e119. Only fields that Studio maps are used.
interface Check {
  score: number;
  findings: { rule: string; message: string; severity: string; target?: { index?: number } }[];
}
export function checkTitle(title: string, highlights?: string, product?: string): Check;
export function checkCompliance(title: string, bullets?: string[]): Check;
export function checkBullets(bullets: string[]): Check;
export function findPromoPhrases(title: string): string[];
export function findTitleBannedCharacters(title: string): string[];
