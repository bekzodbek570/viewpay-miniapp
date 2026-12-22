import {
 S3Client,PutBucketCorsCommand,PutBucketLifecycleConfigurationCommand,CreateMultipartUploadCommand,UploadPartCommand,ListPartsCommand,
 CompleteMultipartUploadCommand,AbortMultipartUploadCommand,HeadObjectCommand,DeleteObjectCommand,GetObjectCommand
} from '@aws-sdk/client-s3';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
export const partBytes=32*1024*1024;
const origins=['https://vibego.uz','https://www.vibego.uz'];
export function filmBucketConfig(env=process.env){
 const bucket=env.FILMS_S3_BUCKET, endpoint=env.FILMS_S3_ENDPOINT;
 if(!bucket||!/^[a-z0-9][a-z0-9-]{2,62}$/.test(bucket)||!env.FILMS_S3_ACCESS_KEY_ID||!env.FILMS_S3_SECRET_ACCESS_KEY||!endpoint)return null;
 const uri=new URL(endpoint);
 if(uri.protocol!=='https:'||uri.pathname!=='/'||uri.port||uri.username||uri.password||uri.search||uri.hash||uri.hostname!=='t3.storageapi.dev')throw Error('Film storage endpoint invalid');
 return {bucket,endpoint:uri.origin,origin:'https://'+bucket+'.'+uri.hostname,region:env.FILMS_S3_REGION||'auto',
   credentials:{accessKeyId:env.FILMS_S3_ACCESS_KEY_ID,secretAccessKey:env.FILMS_S3_SECRET_ACCESS_KEY}};
}
export function filmUploadOrigins(){
 const cfg=filmBucketConfig();
 return cfg?cfg.origin:'https://*.supabase.co';
}
export function createFilmBucket(cfg=filmBucketConfig()){
 if(!cfg)return null;
 const s3=new S3Client({endpoint:cfg.endpoint,region:cfg.region,credentials:cfg.credentials,
   requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'});
 const p=(Key,rest)=>({Bucket:cfg.bucket,Key,...rest});
 const send=(cmd)=>s3.send(cmd,{abortSignal:AbortSignal.timeout(25000)});
 let cors;
 function setupCors(){
   return cors??=send(new PutBucketCorsCommand({Bucket:cfg.bucket,CORSConfiguration:{CORSRules:[{
     AllowedOrigins:origins,AllowedMethods:['PUT','GET','HEAD'],AllowedHeaders:['content-type','range','x-amz-*'],
     ExposeHeaders:['etag','content-range','accept-ranges'],MaxAgeSeconds:3600
   }]}})).then(()=>send(new PutBucketLifecycleConfigurationCommand({Bucket:cfg.bucket,LifecycleConfiguration:{Rules:[{ID:'vibego-films-incomplete',Filter:{Prefix:'kinolar/'},Status:'Enabled',AbortIncompleteMultipartUpload:{DaysAfterInitiation:7}}]}}))).catch(e=>{cors=null;throw e;});
 }
 return {
   async start(key){await setupCors();const out=await send(new CreateMultipartUploadCommand(p(key,{ContentType:'video/mp4',CacheControl:'private, no-store',ContentDisposition:'inline'})));if(!out.UploadId)throw Error('Upload initialization failed');return out.UploadId;},
   async part(key,UploadId,PartNumber,ContentLength){
     const result=await getSignedUrl(s3,new UploadPartCommand(p(key,{UploadId,PartNumber,ContentLength})),
       {expiresIn:900,signableHeaders:new Set(['content-length'])});
     if(!new URL(result).searchParams.get('X-Amz-SignedHeaders')?.split(';').includes('content-length'))throw Error('Part size not signed');
     return result;
   },
   async parts(key,UploadId){const out=await send(new ListPartsCommand(p(key,{UploadId})));if(out.IsTruncated)throw Error('Too many parts');return out.Parts||[];},
   async complete(key,UploadId,parts){await send(new CompleteMultipartUploadCommand(p(key,{UploadId,MultipartUpload:{Parts:parts.map(({PartNumber,ETag})=>({PartNumber,ETag}))}})));},
   async discard(key,UploadId){try{await send(new AbortMultipartUploadCommand(p(key,{UploadId})));}catch(e){if(e.name!=='NoSuchUpload')throw e;}},
   async info(key){try{const out=await send(new HeadObjectCommand(p(key)));return {bytes:out.ContentLength,type:out.ContentType};}catch(e){if(e.name==='NotFound'||e.$metadata?.httpStatusCode===404)return null;throw e;}},
   async remove(key){await send(new DeleteObjectCommand(p(key)));},
   play(key){return getSignedUrl(s3,new GetObjectCommand(p(key)),{expiresIn:3600});}
 };
}
