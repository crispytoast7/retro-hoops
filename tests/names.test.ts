import { describe, expect, test } from 'vitest';
import { nameProblem } from '../src/core/names/clean';

const rot13 = (s: string): string => s.replace(/[a-z]/gi, c => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - b + 13) % 26) + b); });

describe('coach names', () => {
  test('ordinary names are fine, including ones with rude words hiding inside', () => {
    for (const n of ['Austin', 'Jason Weng', 'Jonah Tractenberg', "D'Angelo", 'Mary-Kate', 'J. Smith', 'Hancock', 'Dickens', 'Titus', 'Cassidy', 'Grape', 'Nazir', 'Semenov', 'Swanky', 'Peacock', 'Bass', 'Coach', 'Zoë', 'Analise', 'Kyser', ''])
      expect(nameProblem(n), n).toBeNull();
  });
  test('rude names are stopped, however they are spelled', () => {
    // written in ROT13 here too, so the test file does not read like a list of insults
    for (const n of ['shpx', 'Fuvg Urnq', 'S.H.P.X', 's h p x', 'ShhhhpX', 'Ovgpu', 'qvpx', 'Ovt Qvpx', 'Uvgyre', 'anmv'].map(rot13))
      expect(nameProblem(n), rot13(n)).not.toBeNull();
    expect(nameProblem('5' + rot13('uvg'))).not.toBeNull(); // look-alike numbers are not letters
  });
  test('only letters, and not too long', () => {
    expect(nameProblem('Coach 😀')).not.toBeNull();
    expect(nameProblem('<script>')).not.toBeNull();
    expect(nameProblem('A'.repeat(19))).not.toBeNull();
  });
});
