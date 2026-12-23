import { it } from 'vitest';
import { initPhysics } from '@cf/shared/physics';
import { playToFinish } from './support';

it('ffa: bots play a full match on normandy', async () => {
  await initPhysics();
  playToFinish('ffa', { scoreLimit: 5, map: 'normandy' });
});
