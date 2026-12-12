// Only member endpoints invoke Pages Functions; static public pages stay on Pages CDN.
export async function onRequest({request,env}) {
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/member/'))return new Response(null,{status:404});
  if(!['GET','HEAD','OPTIONS'].includes(request.method)&&request.headers.get('Origin')!==url.origin)return new Response(JSON.stringify({ok:false,error:'forbidden'}),{status:403,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  if(!env.COMMUNITY_API)return new Response(JSON.stringify({ok:false,error:'members_unavailable'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  const upstream=await env.COMMUNITY_API.fetch(request),headers=new Headers(upstream.headers);
  headers.set('Cache-Control','no-store, private');headers.set('Vary','Cookie');
  return new Response(upstream.body,{status:upstream.status,headers});
}
