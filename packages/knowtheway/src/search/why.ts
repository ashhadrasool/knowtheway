export const DEFAULT_WHY_PHRASES: string[] = ['why is', 'why can\'t i', 'why cant i', 'why is it disabled', 'greyed out', 'grayed out', 'disabled'];

export function isWhyQuestion(query: string, phrases: string[] = DEFAULT_WHY_PHRASES): boolean {
  const q = query.toLowerCase();
  return phrases.some((p) => q.includes(p.toLowerCase()));
}
