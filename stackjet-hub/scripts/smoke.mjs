const base = process.env.BASE_URL || 'http://localhost:3004';

async function req(path, { method = 'GET', body, headers } = {}, jar) {
  const h = new Headers(headers || {});
  if (body && !h.has('content-type')) h.set('content-type', 'application/json');
  if (jar?.cookie) h.set('cookie', jar.cookie);
  const res = await fetch(base + path, { method, body, headers: h });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    jar.cookie = setCookie;
  }
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data, headers: res.headers };
}

(async () => {
  const jar = {};
  const reg = await req('/api/auth/register', { method: 'POST', body: JSON.stringify({ email: 'u1@example.com', username: 'u1', name: 'User One', password: 'passw0rd' }) }, jar);
  console.log('REGISTER', reg.status, reg.data);
  if (reg.status !== 200 && reg.data?.error !== 'email_or_username_taken') {
    process.exitCode = 1; return;
  }
  const create = await req('/api/repos', { method: 'POST', body: JSON.stringify({ name: 'demo' }) }, jar);
  console.log('CREATE REPO', create.status, create.data);
  const write = await req('/api/repos/u1/demo/content', { method: 'POST', body: JSON.stringify({ path: '/README.md', content: 'Hello from StackJet Hub', message: 'Add README' }) }, jar);
  console.log('WRITE FILE', write.status, write.data);
  const read = await req('/api/repos/u1/demo/content?path=%2FREADME.md', {}, jar);
  console.log('READ FILE', read.status, read.data);
  const rename = await req('/api/repos/u1/demo/rename', { method: 'POST', body: JSON.stringify({ from: '/README.md', to: '/docs/README.md', message: 'Move README' }) }, jar);
  console.log('RENAME', rename.status, rename.data);
  const listRoot = await req('/api/repos/u1/demo/files?path=%2F', {}, jar);
  console.log('LIST ROOT', listRoot.status, listRoot.data);
  const listDocs = await req('/api/repos/u1/demo/files?path=%2Fdocs', {}, jar);
  console.log('LIST DOCS', listDocs.status, listDocs.data);
  const b64 = Buffer.from('bin-data', 'utf8').toString('base64');
  const upload = await req('/api/repos/u1/demo/upload', { method: 'POST', body: JSON.stringify({ path: '/bin/data.bin', contentBase64: b64 }) }, jar);
  console.log('UPLOAD', upload.status, upload.data);
  const del = await req('/api/repos/u1/demo/delete', { method: 'POST', body: JSON.stringify({ path: '/docs/README.md', message: 'Delete README' }) }, jar);
  console.log('DELETE', del.status, del.data);
  const final = await req('/api/repos/u1/demo/files?path=%2F', {}, jar);
  console.log('LIST FINAL ROOT', final.status, final.data);
})();
