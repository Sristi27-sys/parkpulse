import { describe, expect, it } from 'vitest';
import { messageOf } from './problem';

describe('messageOf', () => {
  it('adds the trace id to a server fault only', () => {
    const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
    expect(messageOf({ status: 500, data: { title: 'Internal Server Error', traceId } })).toBe(
      `Internal Server Error (reference ${traceId})`,
    );
    expect(messageOf({ status: 409, data: { detail: 'Space A-01 is OCCUPIED', traceId } })).toBe(
      'Space A-01 is OCCUPIED',
    );
    expect(messageOf({ status: 'FETCH_ERROR', error: 'offline' })).toBe(
      'Could not reach the API. Please try again.',
    );
  });
});
