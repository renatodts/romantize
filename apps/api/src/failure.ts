/** The body of every error of this API, except `/api/natal-contact`. */
export const failure = (code: string, details?: Record<string, unknown>) => ({
  error: { code, ...details },
});
