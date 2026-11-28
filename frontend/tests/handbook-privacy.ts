const PRIVATE_MARKERS: readonly (readonly [string, RegExp])[] = [
  ['private chapter', /\bdata-chapter\s*=\s*["']17["']/i],
  ['academic identifier', /\b(?:course|module|assessment)\s+(?:code|id|identifier)\s*:\s*[a-z][a-z0-9-]*\d/i],
  ['registration information', /\b(?:student\s+id|(?:student\s+)?registration\s+(?:id|no\.?|number))\b/i],
  ['private document link', /https?:\/\/(?:drive|docs)\.google\.com\//i],
  ['email address', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/i],
  ['local profile path', /\b[a-z]:[\\/](?:users|documents and settings)[\\/]/i],
];

export function handbookPrivacyFindings(html: string): string[] {
  return PRIVATE_MARKERS.filter(([, pattern]) => pattern.test(html)).map(([label]) => label);
}
