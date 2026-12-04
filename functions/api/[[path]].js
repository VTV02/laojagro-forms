const DEFAULT_BACKEND_ORIGIN = 'https://laojagro-forms.onrender.com';

const FORWARDED_REQUEST_HEADERS = [
  'authorization',
  'content-type',
  'accept',
  'accept-language',
  'if-none-match',
  'if-modified-since',
  'user-agent',
];

const STRIPPED_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'cf-ray',
  'cf-cache-status',
  'server',
  'alt-svc',
  'nel',
  'report-to',
]);

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '86400',
      },
    });
  }

  const backendOrigin = (env?.BACKEND_ORIGIN || DEFAULT_BACKEND_ORIGIN).replace(/\/+$/, '');
  const incomingUrl = new URL(request.url);
  const targetUrl = `${backendOrigin}${incomingUrl.pathname}${incomingUrl.search}`;

  const upstreamHeaders = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) upstreamHeaders.set(name, value);
  }

  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp) {
    upstreamHeaders.set('x-forwarded-for', clientIp);
  }
  upstreamHeaders.set('x-forwarded-proto', 'https');

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';

  try {
    const upstreamRes = await fetch(targetUrl, {
      method: request.method,
      headers: upstreamHeaders,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
    });

    // If Render Free is waking up and returns a raw gateway HTML page, send clean JSON
    const contentType = upstreamRes.headers.get('content-type') || '';
    if (
      (upstreamRes.status === 502 || upstreamRes.status === 503 || upstreamRes.status === 504) &&
      !contentType.includes('application/json')
    ) {
      return new Response(
        JSON.stringify({
          error:
            'Máy chủ đang khởi động lại (15–30 giây), vui lòng bấm thử lại! / ເຊີບເວີກຳລັງເລີ່ມຕົ້ນໃໝ່, ກະລຸນາລອງໃໝ່!',
        }),
        {
          status: 503,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Proxy': 'cloudflare-pages',
          },
        }
      );
    }

    const resHeaders = new Headers();
    upstreamRes.headers.forEach((value, key) => {
      if (!STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) {
        resHeaders.set(key, value);
      }
    });

    if (!resHeaders.has('cache-control')) {
      resHeaders.set('Cache-Control', 'no-store');
    }
    resHeaders.set('X-Proxy', 'cloudflare-pages');

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: resHeaders,
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error:
          'Không thể kết nối máy chủ backend, vui lòng thử lại sau vài giây! / ບໍ່ສາມາດເຊື່ອມຕໍ່ເຊີບເວີໄດ້, ກະລຸນາລອງໃໝ່!',
        detail: err?.message || 'upstream_fetch_failed',
      }),
      {
        status: 502,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Proxy': 'cloudflare-pages',
        },
      }
    );
  }
}
