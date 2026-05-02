export interface ApiSuccess<T extends Record<string, unknown> = Record<string, never>> {
  ok: true;
  data: T;
}

export interface ApiError {
  ok: false;
  error: string;
}

export function successResponse<T extends Record<string, unknown>>(data: T): ApiSuccess<T> {
  return {
    ok: true,
    data
  };
}

export function errorResponse(error: string): ApiError {
  return {
    ok: false,
    error
  };
}
