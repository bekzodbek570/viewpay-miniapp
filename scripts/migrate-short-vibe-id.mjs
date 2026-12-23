// Operator-only bounded inspection or one durable batch; never logs account IDs.
// Production sweeps are scheduled by VIBEGO_SHORT_ID_MIGRATION=apply.
import {prepareRegistration} from '../api/profile.js';
import {createShortVibeIds} from '../api/_lib/short-vibe-id.js';
import {createShortIdMigrationWorker} from '../api/_lib/short-id-migration.js';
const args=process.argv.slice(2),apply=args.includes('--apply');
const offsetArg=args.find(a=>a.startsWith('--offset='));
if(args.some(x=>x!=='--apply'&&!/^--offset=\d{1,6}$/.test(x))||(apply&&offsetArg))throw Error('Unknown or invalid argument');
if(apply){
 if(process.env.VIBEGO_SHORT_ID_ENABLED!=='true'||process.env.VIBEGO_SHORT_ID_MIGRATION!=='apply')throw Error('Both explicit flags required for migration');
 const worker=createShortIdMigrationWorker({open:prepareRegistration,log:{info(){},warn(){}}});
 const result=await worker.step();
 console.log(JSON.stringify(result));
 if(result.status==='retry')process.exitCode=1;
}else{
 const ids=createShortVibeIds(prepareRegistration);
 const offset=offsetArg?Number(offsetArg.split('=')[1]):0;
 const batch=await ids.migrate({dryRun:true,offset,limit:100});
 console.log(JSON.stringify({dryRun:true,registered:batch.registered,scanned:batch.scanned,skipped:batch.skipped,nextOffset:batch.nextOffset}));
}
