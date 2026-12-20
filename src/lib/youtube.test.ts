import { describe, expect, it } from 'vitest';
import { pickTrack } from './youtube';

describe('pickTrack', () => {
  it('prefers English creator captions, then English auto captions', () => {
    const asrEn = { languageCode: 'en', kind: 'asr' };
    const manEn = { languageCode: 'en-US' };
    const manFr = { languageCode: 'fr' };
    expect(pickTrack([manFr, asrEn, manEn])).toBe(manEn);
    expect(pickTrack([manFr, asrEn])).toBe(asrEn);
    expect(pickTrack([{ languageCode: 'de', kind: 'asr' }, manFr])).toBe(manFr);
    expect(pickTrack([])).toBeUndefined();
  });
});
