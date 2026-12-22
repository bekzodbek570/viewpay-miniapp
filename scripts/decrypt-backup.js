// Offline recovery only. No database or network writes are performed.
import {readFile,writeFile} from 'node:fs/promises';
import {basename} from 'node:path';
import {openBackup} from '../api/_lib/private-backup.js';
const [input,output]=process.argv.slice(2);
const day=input&&basename(input).match(/^(\d{4}-\d{2}-\d{2})\.vgb$/)?.[1];
if(!day||!output)throw Error('Usage: node scripts/decrypt-backup.js YYYY-MM-DD.vgb recovered.json');
const snapshot=openBackup(await readFile(input),process.env.VIBE_BACKUP_KEY,day);
await writeFile(output,JSON.stringify(snapshot),{flag:'wx',mode:0o600});
console.log('Verified recovery archive written locally; do not make it public.');
