// Operator-only migration. Dry run by default; use explicitly authorized --apply
// only after backup and new client rollout are ready. Uses established private store.
import {prepareRegistration} from '../api/profile.js';
import {createShortVibeIds} from '../api/_lib/short-vibe-id.js';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(x=>x!=='--apply'))throw Error('Unknown argument');
if(apply&&process.env.VIBEGO_SHORT_ID_ENABLED!=='true')throw Error('Explicit feature enable required for migration');
const ids=createShortVibeIds(prepareRegistration,{enabled:()=>true});
let offset=0,total=0,processed=0,skipped=0;
do{
 const batch=await ids.migrate({dryRun:!apply,offset,limit:100});
 total+=batch.registered;processed+=batch.assigned;skipped+=batch.skipped;offset=batch.nextOffset;
 // Log aggregate counts only. Never print private account IDs.
 console.log(JSON.stringify({dryRun:!apply,total,processed,skipped,more:offset!==null}));
}while(offset!==null);
