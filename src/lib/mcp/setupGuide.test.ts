import { describe, expect, it } from 'vitest';
import { connectorGuidePage, connectorGuideText } from './setupGuide';

// 1 Dec 2026: an AI that opened the connector link got "unauthorized" and told its person the link was
// locked. The link now tells the AI to add itself, and the person how, in plain words.
describe('connector setup guide', () => {
  const url = 'https://roam-roan.vercel.app/api/mcp';
  it('tells an AI to add the link as a connector itself, and gives the person the steps', () => {
    const t = connectorGuideText(url);
    expect(t).toContain(url);
    expect(t).toMatch(/add this URL as a custom connector/i);
    expect(t).toMatch(/do it now, without waiting for the person to ask/);
    expect(t).toMatch(/Add custom connector/);
    expect(t).toMatch(/tap Allow/);
  });
  it('gives a browser a page with the link, the steps and a way to sign in', () => {
    const p = connectorGuidePage(url, 'https://roam-roan.vercel.app');
    expect(p).toContain(`<code>${url}</code>`);
    expect(p).toContain('href="https://roam-roan.vercel.app/?signin=1"');
    expect(p).toMatch(/add this as a connector/);
  });
  it('escapes what it prints', () => {
    expect(connectorGuidePage('https://x/<b>', 'https://x')).toContain('https://x/&lt;b&gt;');
  });
});
