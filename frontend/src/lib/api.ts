type ApiEnvelope<T> = {
  success: boolean;
  message?: string;
  data?: T;
  code?: string;
  details?: unknown;
};

/** Sunucu 403 LICENSE_INVALID döndüğünde LicenseGate'e haber verilir */
export const LICENSE_INVALID_EVENT = 'license:invalid';

function notifyLicenseInvalid(status: number, json: ApiEnvelope<unknown>) {
  if (status !== 403 || json.code !== 'LICENSE_INVALID') return;
  window.dispatchEvent(new CustomEvent(LICENSE_INVALID_EVENT, { detail: json.details ?? null }));
}

/** Statik yayın / API yok — yanıt JSON değil */
export class ApiUnavailableError extends Error {
  constructor(message = 'API kullanılamıyor') {
    super(message);
    this.name = 'ApiUnavailableError';
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let res: Response;
  try {
    res = await fetch(path, { ...options, headers });
  } catch {
    throw new ApiUnavailableError();
  }

  const text = await res.text();
  let json: ApiEnvelope<T>;
  try {
    json = JSON.parse(text) as ApiEnvelope<T>;
  } catch {
    // SPA / nginx HTML döndü — gerçek API yok
    throw new ApiUnavailableError();
  }

  if (!res.ok || !json.success) {
    notifyLicenseInvalid(res.status, json);
    throw new Error(json.message || 'İstek başarısız');
  }

  return json.data as T;
}

export const api = {
  get: <T,>(path: string, token?: string | null) =>
    request<T>(path, { method: 'GET' }, token),

  post: <T,>(path: string, body?: unknown, token?: string | null) =>
    request<T>(
      path,
      {
        method: 'POST',
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      token,
    ),

  /** multipart (dosya yükleme) — Content-Type sınırını tarayıcı koyar */
  postForm: async <T,>(path: string, formData: FormData, token?: string | null): Promise<T> => {
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    let res: Response;
    try {
      res = await fetch(path, { method: 'POST', headers, body: formData });
    } catch {
      throw new ApiUnavailableError();
    }
    const text = await res.text();
    let json: ApiEnvelope<T>;
    try {
      json = JSON.parse(text) as ApiEnvelope<T>;
    } catch {
      throw new ApiUnavailableError();
    }
    if (!res.ok || !json.success) {
      notifyLicenseInvalid(res.status, json);
      throw new Error(json.message || 'İstek başarısız');
    }
    return json.data as T;
  },

  patch: <T,>(path: string, body?: unknown, token?: string | null) =>
    request<T>(
      path,
      {
        method: 'PATCH',
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      token,
    ),

  put: <T,>(path: string, body?: unknown, token?: string | null) =>
    request<T>(
      path,
      {
        method: 'PUT',
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      token,
    ),

  delete: <T,>(path: string, token?: string | null, body?: unknown) =>
    request<T>(
      path,
      {
        method: 'DELETE',
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      token,
    ),
};