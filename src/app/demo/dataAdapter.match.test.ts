// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
const sdk = vi.hoisted(() => ({ createBrowserClient: vi.fn(() => ({ real: true })) }));
vi.mock('@supabase/ssr', () => sdk);
import { createClient } from '@/lib/supabase/client';
import { installStub } from './dataAdapter';
import { createTrainingState } from './trainingState';

// 30 Nov 2026: the landing sample's flight saved its "Leave home" time with queuedUpdate, which
// addresses the row with .match({ id }). The stub ignored .match, so every card in the journey
// became the flight. An edit or a delete must touch only the row it names.
it('narrows an update or delete addressed with .match to that row', async () => {
  history.replaceState({}, '', '/demo');
  const model = createTrainingState(false, { key: 'match-test', tables: { places: [], cards: [{ id: 'a', details: { title: 'A' } }, { id: 'b', details: { title: 'B' } }] } });
  installStub({ userId: 'owner-preview', tables: model.tables, onWrite: model.onWrite });
  const sb = createClient();
  await sb.from('cards').update({ details: { title: 'A2' } }).match({ id: 'a' });
  expect((model.tables.cards as { id: string; details: { title: string } }[]).map((c) => c.details.title)).toEqual(['A2', 'B']);
  await sb.from('cards').delete().match({ id: 'b' });
  expect((model.tables.cards as { id: string }[]).map((c) => c.id)).toEqual(['a']);
  history.replaceState({}, '', '/');
});

// 1 Dec 2026: the examples store cards without their place; a read joins it back, as
// `place:places(...)` does, or Settings' Bookings said "No flight or hotel yet" on every trip.
it('joins a card read to its place', async () => {
  history.replaceState({}, '', '/demo');
  const model = createTrainingState(false, { key: 'join-test', tables: { places: [{ id: 'p1', title: 'Villa', sub_type: 'hotel' }], cards: [{ id: 'c1', trip_id: 't', place_id: 'p1', details: {} }, { id: 'c2', trip_id: 't', place_id: null, details: {} }] } });
  installStub({ userId: 'owner-preview', tables: model.tables, onWrite: model.onWrite });
  const { data } = await createClient().from('cards').select('id, place:places(sub_type, title)').eq('trip_id', 't');
  expect((data as unknown as { place: { title: string } | null }[]).map((c) => c.place?.title ?? null)).toEqual(['Villa', null]);
  history.replaceState({}, '', '/');
});
