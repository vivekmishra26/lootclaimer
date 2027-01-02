import {describe,it,expect,vi} from 'vitest';
import {aiDisclosure,checkDisclosures} from '@/adapters/steam/disclosures';
import {createDefaults} from '@/core/storage';
import {classifyGame} from '@/core/gameView';
import {filterClaimable} from '@/core/runner';
import {libraryCSV,libraryMonth} from '@/core/library';
import {scrubText} from '@/core/problemReport';
import {parseLunaResponse} from '@/adapters/primegaming/api';
import type {FreeGame} from '@/core/types';

const game:FreeGame={platform:'steam',key:'42',title:'Example',url:'https://store.steampowered.com/app/42/',traits:{tags:['1667']}};
const page='<div id="appHubAppName">Example</div><div id="game_area_description">Description</div>';
describe('Steam filters',()=>{
 it('requires a product page for disclosure checks',()=>{
   expect(aiDisclosure('<main>Age check</main>')).toBeNull();
   expect(aiDisclosure(page)).toBe(false);
   expect(aiDisclosure(page+'<h2>AI Generated Content Disclosure</h2>')).toBe(true);
 });
 it('excludes matching tags consistently from manual and scheduled claims',()=>{
   const state=createDefaults();state.settings.skipSteamTags=['1667'];
   expect(classifyGame(game,state,1).reason).toContain('tag');
   expect(filterClaimable('steam',state,[game],1).claimable).toEqual([]);
 });
 it.each([true,false,null])('applies disclosure preference to %s',ai=>{
   const state=createDefaults();state.settings.skipSteamAI=true;
   const g={...game,traits:{aiDisclosure:ai}};
   expect(classifyGame(g,state,1).state==='claimable').toBe(ai===false);
   expect(filterClaimable('steam',state,[g],1).claimable.length).toBe(ai===false?1:0);
 });
 it('stops on rate limits without treating unknown pages as clear',async()=>{
   const request=vi.fn(async()=>new Response('',{status:429}));
   await checkDisclosures([game,game],request);
   expect(request).toHaveBeenCalledTimes(1);
   expect(game.traits?.aiDisclosure).toBeUndefined();
 });
});
describe('local library and diagnostics',()=>{
 it('uses local calendar months',()=>expect(libraryMonth(new Date(2026,1,1).getTime())).toBe('2026-02'));
 it('quotes store titles and suppresses spreadsheet formulas, URLs and hidden fields',()=>{
   const csv=libraryCSV([{...game,claimedAt:1,title:'\t=FORMULA("bad")\nnext'}]);
   expect(csv).toContain(`"' =FORMULA(""bad"") next"`);
   expect(csv).not.toContain('https://');
   expect(csv.trim().split('\n')).toHaveLength(2);
   const tricky=libraryCSV([
     {...game,claimedAt:1,title:'\u200B=1+1'},
     {...game,claimedAt:1,title:'|calc'},
     {...game,claimedAt:1,title:'＝1+1'},
     {...game,claimedAt:1,title:undefined as unknown as string},
   ]);
   expect(tricky).toContain(`"'\u200B=1+1"`);
   expect(tricky).toContain(`"'|calc"`);
   expect(tricky).toContain(`"'＝1+1"`);
   expect(tricky).toContain(`""`);
 });
 it('removes paths and alphabetic product keys',()=>{
   expect(scrubText('https://store.example/checkout/personal AAAAB-BBBBB-CCCCC')).toBe('[url] [code]');
 });
 it('does not claim a Prime item with absent canClaim evidence',()=>{
   const item={title:'Title',id:'key',offers:{offerSelfConnection:{eligibility:{isClaimed:false}}}};
   const response=parseLunaResponse(JSON.stringify({data:{currentUser:{isSignedIn:true,isAmazonPrime:true},items:[item]}}));
   expect(classifyGame(response.games[0]!,createDefaults(),1).state).toBe('inactive');
 });
});
