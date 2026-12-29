import { expect, it } from 'vitest';
import { flaw } from './mixes';

it('reste borné et déterministe pour tous les mélanges de 2 à 4 matières (2/4)', () => expect(flaw(1, 4)).toBeNull(), 60000);
