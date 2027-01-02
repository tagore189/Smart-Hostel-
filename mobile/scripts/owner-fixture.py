"""Used only in the disposable offline Android test job."""
from pathlib import Path
p = Path('services/api.ts')
p.write_text(p.read_text() + """
const ownerFixture = { id: 'fixture', role: 'SUPER_ADMIN', name: 'Demo Owner', hostel: 'demo', settings: { hostelName: 'Demo House' } };
global.fetch = async (url, options) => {
  const path = String(url).split('/api').pop();
  const body = JSON.parse(String(options?.body || '{}'));
  const payload = path === '/auth/register-owner' && body.hostelName === 'Demo House'
    ? { user: ownerFixture, token: 'local-test' }
    : path === '/auth/me' && (options?.headers as any)?.Authorization === 'Bearer local-test'
      ? { user: ownerFixture }
      : path === '/notifications' ? { data: [] } : { data: {} };
  return new Response(JSON.stringify({success:true, ...payload}), {status: path === '/auth/register-owner' ? 201 : 200});
};
""")
p = Path('app/(auth)/login.tsx')
s = p.read_text().replace("setMode(next);", """setMode(next);
    if(next === 'owner'){
      setDetails({hostelName:'Demo House',city:'Demo',phone:'9000000000',name:'Demo Owner'});
      setIdentifier('demo@example.invalid');
      setPassword('FixtureOnly123');
      return;
    }""")
p.write_text(s)
