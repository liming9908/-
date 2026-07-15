/**
 * 前端 API 请求封装
 * 用法：API.get('/status')、API.post('/server/start', { ... })
 */
(function (global) {
  const BASE = '/api';

  async function request(method, path, body, opts = {}) {
    const url = BASE + path;
    const headers = { 'Content-Type': 'application/json' };
    if (opts.headers) Object.assign(headers, opts.headers);

    const config = {
      method,
      headers,
    };

    if (body !== undefined && body !== null) {
      if (body instanceof FormData) {
        delete config.headers['Content-Type'];
        config.body = body;
      } else {
        config.body = JSON.stringify(body);
      }
    }

    let res;
    try {
      res = await fetch(url, config);
    } catch (err) {
      throw new Error('网络请求失败: ' + err.message);
    }

    let json = {};
    try { json = await res.json(); } catch (_) {}

    if (!res.ok || json.success === false) {
      throw new Error(json.message || `请求失败 (${res.status})`);
    }
    return json.data;
  }

  const API = {
    get: (path, params) => {
      if (params) {
        const qs = new URLSearchParams(params).toString();
        return request('GET', path + (qs ? '?' + qs : ''));
      }
      return request('GET', path);
    },
    post: (path, body) => request('POST', path, body || {}),
    put: (path, body) => request('PUT', path, body || {}),
    delete: (path) => request('DELETE', path),
    upload: (path, formData) => request('POST', path, formData),
  };

  global.API = API;
})(window);
