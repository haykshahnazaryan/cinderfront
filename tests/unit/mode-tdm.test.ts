import { it } from 'vitest';
import { initPhysics } from '@cf/shared/physics';
import { playToFinish } from './support';

it('tdm: bots play a full match on stalingrad', async () => {
  await initPhysics();
  playToFinish('tdm', { scoreLimit: 12 });
});
