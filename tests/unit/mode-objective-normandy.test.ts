import { it } from 'vitest';
import { initPhysics } from '@cf/shared/physics';
import { playToFinish } from './support';

it('objective: bots play a full match on normandy', async () => {
  await initPhysics();
  playToFinish('objective', { minutes: 3, map: 'normandy' });
});
