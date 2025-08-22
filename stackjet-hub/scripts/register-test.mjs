// Node 18+ required for fetch
const endpoint = process.env.URL || 'http://localhost:3003';
async function main() {
  const res = await fetch(endpoint + '/api/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'alice@example.com', username: 'alice', name: 'Alice', password: 'test1234' }),
    redirect: 'manual'
  });
  const text = await res.text();
  console.log('status', res.status);
  console.log('body', text);
}
main().catch((e) => { console.error(e); process.exit(1); });
