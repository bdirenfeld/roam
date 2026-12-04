// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
const auth = vi.hoisted(() => ({ signInWithGoogle: vi.fn(), signInWithEmail: vi.fn() }));
vi.mock('@/lib/auth-actions', () => auth);
// next/font only runs inside Next's compiler.
vi.mock('next/font/google', () => ({ Playfair_Display: () => ({ variable: 'rl-serif', className: '' }) }));
import ReleasedLandingPage from './ReleasedLandingPage';
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable:true, value:function(){this.setAttribute('open','')} });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable:true, value:function(){this.removeAttribute('open')} });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it('copies the connector and keeps the Paris sample journey demo available', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  render(<ReleasedLandingPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('https://roam-roan.vercel.app/api/mcp'));
  await waitFor(() => expect(screen.getAllByRole('status').some(el => el.textContent === 'Copied.')).toBe(true));
  expect(screen.getByTitle('Interactive Roam sample journey').getAttribute('src')).toBe('/demo?view=week&trip=paris');
  fireEvent.click(screen.getByRole('button', { name: 'Phone' }));
  expect(screen.getByTitle('Interactive Roam sample journey').getAttribute('src')).toBe('/demo?view=day&trip=paris');
  // The example tiles swap the trip in the frame (1 Dec 2026).
  fireEvent.click(screen.getByRole('tab', { name: /Tuscany and Rome/ }));
  expect(screen.getByTitle('Interactive Roam sample journey').getAttribute('src')).toBe('/demo?view=day&trip=italy');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('All of the trip.None of the friction.');
});
it('offers a manual copy fallback if clipboard access fails', async () => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
  render(<ReleasedLandingPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Connector link')));
  expect(screen.getByText('Select the link and copy it.')).toBeTruthy();
});
it('returns Google sign-in to existing journeys rather than forcing creation', async () => {
  render(<ReleasedLandingPage signInFailed />);
  expect(screen.getByRole('alert').textContent).toContain('Sign-in didn’t finish');
  fireEvent.click(screen.getByRole('button',{name:'Sign in'}));
  expect(screen.getByRole('heading',{name:'Sign in to Roam.'})).toBeTruthy();
  expect(screen.queryByText('Plan your journey.')).toBeNull();
  expect(screen.getByRole('button',{name:'Close sign-in'})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Continue with Google'}));
  await waitFor(()=>expect(auth.signInWithGoogle).toHaveBeenCalledWith('/trips'));
});
it('returns email sign-in to journeys too', async () => {
  auth.signInWithEmail.mockResolvedValue({ sent: true, message: 'Check your inbox' });
  render(<ReleasedLandingPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'traveller@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Email me a sign-in link' }));
  await waitFor(() => expect(auth.signInWithEmail).toHaveBeenCalledWith('traveller@example.com', '/trips'));
});

it('opens sign-in straight away when a trip link or the connector sent the visitor here', () => {
  render(<ReleasedLandingPage openSignIn />);
  expect(document.querySelector('dialog.roam-auth')?.hasAttribute('open')).toBe(true);
});

it('Connect your AI shows the AI chat building the trip in Roam, not the old day screenshot', () => {
  const { container } = render(<ReleasedLandingPage />);
  const chat = container.querySelector('#connect .rl-aic');
  expect(chat).not.toBeNull();
  const text = chat!.textContent ?? '';
  for (const step of ['Created the trip', 'Added 24 places across 8 days', 'Flights there and back', 'Two hotels', 'Trains and drives between', 'Open in Roam']) expect(text).toContain(step);
  expect(container.querySelector('#connect img[src*="paris-week"]')).toBeNull();
});
it('pricing shows each price on one of his trip photos, and every photo exists', async () => {
  const { existsSync } = await import('node:fs');
  const path = await import('node:path');
  const { container } = render(<ReleasedLandingPage />);
  const tiers = Array.from(container.querySelectorAll('#pricing .rl-tier')) as HTMLElement[];
  expect(tiers).toHaveLength(3);
  const srcs = [tiers[0].style.backgroundImage, tiers[1].style.backgroundImage,
    ...Array.from(tiers[2].querySelectorAll('.rl-tier-grid i')).map((i) => (i as HTMLElement).style.backgroundImage)]
    .map((b) => b.replace(/^url\(["']?|["']?\)$/g, ''));
  expect(srcs).toHaveLength(8);
  for (const s of srcs) expect(existsSync(path.join(process.cwd(), 'public', s)), s).toBe(true);
  expect(tiers.map((t) => t.querySelector('.rl-tier-amt')?.textContent)).toEqual(['Free', '$29.95', '$70 / year']);
});
