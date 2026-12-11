export const DEFAULT_WHY_PHRASES: string[] = ['why is', 'why can\'t i', 'why cant i', 'why is it disabled', 'greyed out', 'grayed out', 'disabled'];

// phones and word processors often type curly apostrophes ("can’t"); match them like a straight one
const normalize = (text: string): string => text.toLowerCase().replace(/[‘’]/g, "'");

export function isWhyQuestion(query: string, phrases: string[] = DEFAULT_WHY_PHRASES): boolean {
  const q = normalize(query);
  return phrases.some((p) => q.includes(normalize(p)));
}
