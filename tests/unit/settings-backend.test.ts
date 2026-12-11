import { describe, expect, it } from 'vitest';
import { fromStorage } from '../../src/app/state/settings';

describe('saved mail source', () => {
  it('moves a saved Gmail API choice to the session and drops its client ID', () => {
    const settings = fromStorage({ backend: 'api', oauthClientId: '1234-abcd.apps.googleusercontent.com' });
    expect(settings.backend).toBe('session');
    expect('oauthClientId' in settings).toBe(false);
  });

  it('keeps the session and demo choices', () => {
    expect(fromStorage({ backend: 'session' }).backend).toBe('session');
    expect(fromStorage({ backend: 'demo' }).backend).toBe('demo');
  });
});
