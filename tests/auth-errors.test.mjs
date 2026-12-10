import assert from 'node:assert/strict';
import test from 'node:test';
import { authErrorCode } from '../static/src/lib/auth-errors.ts';

test('keeps provider codes while classifying network and service outages', () => {
  assert.equal(authErrorCode({ code: 'invalid_credentials', status: 400 }), 'invalid_credentials');
  assert.equal(authErrorCode({ status: 503 }), 'service_unavailable');
  assert.equal(authErrorCode({ name: 'AuthRetryableFetchError' }), 'network_error');
  assert.equal(authErrorCode(new TypeError('Failed to fetch')), 'network_error');
  assert.equal(authErrorCode({ name: 'AbortError' }), 'network_error');
  assert.equal(authErrorCode({ status: 429 }), 'over_request_rate_limit');
});

test('does not expose unknown provider responses or credential-shaped text', () => {
  assert.equal(authErrorCode({ message: 'sensitive-provider-response' }), 'default');
  assert.equal(authErrorCode('sensitive-provider-response'), 'default');
  assert.equal(authErrorCode(null), 'default');
});
