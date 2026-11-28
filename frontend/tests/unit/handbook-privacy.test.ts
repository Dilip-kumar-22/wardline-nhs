import { describe, expect, it } from 'vitest';
import { handbookPrivacyFindings } from '../handbook-privacy';

describe('public handbook privacy', () => {
  it.each([
    ['<section data-chapter="17"></section>', 'private chapter'],
    ['<p>Course code: SYNTH-071</p>', 'academic identifier'],
    ['<p>Assessment ID: FABLE-204</p>', 'academic identifier'],
    ['<p>Student registration number: SAMPLE-0009</p>', 'registration information'],
    ['<a href="https://drive.google.com/drive/folders/fictitious-review">Fixture</a>', 'private document link'],
    ['<p>reviewer@example.invalid</p>', 'email address'],
    ['<code>Z:\\Users\\FictionalReviewer\\notes</code>', 'local profile path'],
  ])('rejects synthetic fixture %s', (html, finding) => {
    expect(handbookPrivacyFindings(html)).toContain(finding);
  });

  it('permits an educational viva and a public attribution link', () => {
    const html = '<section data-chapter="16"><h1>Viva practice</h1><a href="https://www.england.nhs.uk/statistics/">NHS England</a></section>';
    expect(handbookPrivacyFindings(html)).toEqual([]);
  });
});
