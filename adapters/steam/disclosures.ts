import { parse } from 'node-html-parser';
import type { FreeGame } from '@/core/types';

export function aiDisclosure(html:string):boolean|null {
 const doc=parse(html);
 if(!doc.querySelector('#appHubAppName, .apphub_AppName') || !doc.querySelector('#game_area_description, .game_area_description'))return null;
 return doc.querySelectorAll('h2,h3').some(el=>/^ai generated content disclosure$/i.test(el.text.replace(/[-\s]+/g,' ').trim()));
}

export async function checkDisclosures(games:FreeGame[],request:typeof fetch){
 for(const game of games){
  if(game.extra?.owned)continue;
  try {
   const url=new URL(game.url);
   url.searchParams.set('l','english');
   const res=await request(url.href,{credentials:'omit',signal:AbortSignal.timeout(6500)});
   if(res.status===429)break;
   if(!res.ok || !res.url)continue;
   const finalUrl=new URL(res.url);
   const parts=finalUrl.pathname.split('/');
   if(finalUrl.origin!=='https://store.steampowered.com' || parts[1]!=='app' || parts[2]!==game.key)continue;
   game.traits={...game.traits,aiDisclosure:aiDisclosure(await res.text())};
  } catch { /* A missing disclosure check must never authorize a filtered game. */ }
 }
}
