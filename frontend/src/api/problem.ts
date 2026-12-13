import type { FetchBaseQueryError } from '@reduxjs/toolkit/query';
import type { SerializedError } from '@reduxjs/toolkit';
import type { ProblemDetail } from './types';

/** The API's ProblemDetail from an RTK Query error, or a generic one for network failures. */
export function problemOf(
  error: FetchBaseQueryError | SerializedError | undefined,
): ProblemDetail | null {
  if (!error) return null;
  if ('status' in error) {
    if (typeof error.status === 'number' && error.data && typeof error.data === 'object') {
      return { status: error.status, ...(error.data as Partial<ProblemDetail>) };
    }
    return {
      status: 0,
      title: 'Network error',
      detail: 'Could not reach the API. Please try again.',
    };
  }
  return { status: 0, title: 'Error', detail: error.message ?? 'Something went wrong.' };
}

/** A message to show; a server fault adds its trace id, so it can be reported and looked up. */
export function messageOf(error: FetchBaseQueryError | SerializedError | undefined): string {
  const problem = problemOf(error);
  const text = problem?.detail ?? problem?.title ?? 'Something went wrong.';
  return problem && problem.status >= 500 && problem.traceId
    ? `${text} (reference ${problem.traceId})`
    : text;
}
