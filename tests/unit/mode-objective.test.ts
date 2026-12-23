import { it } from 'vitest';
import { initPhysics } from '@cf/shared/physics';
import { playToFinish } from './support';

it('objective: bots play a full match on konigsberg', async () => {
  await initPhysics();
  playToFinish('objective', { minutes: 6, map: 'konigsberg' });
});
