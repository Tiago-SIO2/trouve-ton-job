import type {Offer} from "./types";
import {normalizeCompanyName,normalizeEmailForDedupe} from "./stage-bordeaux";
import {contactRank,hiringRank} from "./relevance";
import { detectMarketContract } from "./market-match";

type State = "active"|"expired"|"unknown";
type Listing = Pick<Offer,"partnerUrl"|"validThrough"|"listingState"|"checkedAt"|"mission"|"publishedAt"> &
  Partial<Pick<Offer,"location"|"address"|"company"|"sourceContract">>;

function boardUrl(raw?:string){
  if(!raw)return;
  try {
    const u=new URL(raw);
    if(u.protocol!=="https:"||u.port||u.username||u.password)return;
    if((u.hostname==="www.hellowork.com"&&/^\/fr-fr\/emplois\/\d+\.html$/.test(u.pathname))||
       (u.hostname==="candidat.francetravail.fr"&&/^\/offres\/recherche\/detail\/[a-z0-9-]+$/i.test(u.pathname)))
      return u.origin+u.pathname;
  }catch{}
}

function past(value?:string){
  if(!value)return false;
  return Date.parse(value.length===10?value+"T23:59:59Z":value)<Date.now();
}
export function readPosting(html:string):Listing {
  const unknown:Listing={listingState:"unknown"};
  for(const block of Array.from(html.matchAll(/<script\b[^>]*type=["']application\/ld(?:\+|&#x2b;|&#43;)json["'][^>]*>([\s\S]*?)<\/script>/gi))){
    try{
      const data=JSON.parse(block[1]);
      const jobs=Array.isArray(data)?data:(data?.["@graph"]||[data]);
      const job=jobs.find((j:any)=>[j?.["@type"]].flat().includes("JobPosting"));
      if(!job)continue;
      const validThrough=typeof job.validThrough==="string"?job.validThrough:undefined;
      const publishedAt=typeof job.datePosted==="string"?job.datePosted:undefined;
      const mission=String(job.description||"").replace(/<[^>]*>|&nbsp;/g," ").replace(/\s+/g," ").trim().slice(0,1500);
      const locations = [job.jobLocation].flat().map(place => place?.address)
        .filter(address => typeof address?.addressLocality === "string" && address.addressLocality.trim())
        .map(address => [address.addressLocality, address.postalCode].filter(value => typeof value === "string" && value.trim()).join(" "));
      const location = Array.from(new Set(locations)).join(" / ");
      const company = typeof job.hiringOrganization?.name === "string" ? job.hiringOrganization.name.trim() : "";
      const sourceContract = detectMarketContract([job.employmentType].flat().filter(value => typeof value === "string").join(" "))
        || detectMarketContract(mission.match(/\b(?:type de contrat|contrat)\s*[:–-]\s*([^.!\n]{1,60})/i)?.[1] || "");
      return {validThrough,publishedAt,mission, ...(location ? { location, address: location } : {}),
        ...(company ? { company } : {}), ...(sourceContract ? { sourceContract } : {}), listingState:past(validThrough)?"expired":
        validThrough && Number.isFinite(Date.parse(validThrough))?"active":"unknown"};
    }catch{}
  }
  return unknown;
}

const cache=new Map<string,{until:number;promise:Promise<Listing>}>();
async function lookup(url:string):Promise<Listing>{
  const checkedAt=new Date().toISOString();
  try{
    const res=await fetch(url,{redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(1800)});
    if(res.status===404||res.status===410)return {listingState:"expired",checkedAt};
    if(res.ok){
      const html=await res.text();
      if(/(?:cette offre (?:d['’]emploi )?(?:a expiré|n['’]est plus disponible|est pourvue)|offre expirée|>\s*n['’]est plus disponible)\s*[.!<]/i.test(html))
        return {listingState:"expired",checkedAt};
      return {...readPosting(html),checkedAt};
    }
  }catch{}
  return {listingState:"unknown",checkedAt};
}
function check(url:string){
  const found=cache.get(url);
  if(found&&found.until>Date.now())return found.promise;
  if(cache.size>=512)cache.delete(cache.keys().next().value!);
  const entry={until:Date.now()+3600000,promise:lookup(url)};
  cache.set(url,entry);
  entry.promise.then(v=>{if(v.listingState==="unknown")entry.until=Date.now()+180000});
  return entry.promise;
}

export async function freshListings<T extends Listing & {status?:string}>(items:T[],limit=10):Promise<T[]>{
  let budget=limit;
  const rows=await Promise.all(items.map(async item=>{
    if(item.status==="Postulé")return item;
    if(past(item.validThrough))return null;
    const url=boardUrl(item.partnerUrl);
    const recent=Date.now()-Date.parse(item.checkedAt||"")<3600000;
    if(recent&&item.listingState==="expired")return null;
    if(!url||recent||((cache.get(url)?.until||0)<=Date.now()&&budget--<=0))return item;
    const r=await check(url);
    if(r.listingState==="expired")return null;
    return {...item,...r,mission:r.mission||item.mission,publishedAt:r.publishedAt||item.publishedAt,
      validThrough:r.validThrough||item.validThrough};
  }));
  return rows.filter(Boolean) as T[];
}

function identities(o:Offer){
  const keys=["id:"+o.id];
  const url=boardUrl(o.partnerUrl);
  if(url)keys.push("url:"+url);
  const company=normalizeCompanyName(o.company);
  if(o.category==="STUDENT_JOB"){
    if(company)keys.push("student:"+company+":"+o.title.toLowerCase().trim()+":"+o.location.toLowerCase().trim());
    return keys;
  }
  const email=normalizeEmailForDedupe(o.selectedEmail);
  const domain=(o.domain||"").toLowerCase().replace(/^www\./,"").trim();
  if(company && !/^entreprise (recruteur|bordeaux)$/i.test(o.company))keys.push("name:"+company);
  if(email)keys.push("mail:"+email);
  if(/^\d{14}$/.test(o.siret||""))keys.push("siret:"+o.siret);
  if(domain.includes(".")&&!/(?:gmail|outlook|hotmail|yahoo|hellowork|francetravail|labonnealternance|indeed)\./.test(domain))keys.push("domain:"+domain);
  return keys;
}

// Keep historical records untouched. Only collapse new discoveries within their search scope.
export function uniqueDiscoveries(batch:Offer[],existing:Offer[]){
  const seen=new Set<string>();
  const scope=(o:Offer)=>o.category==="STUDENT_JOB"?"job":(o.sectorId||"tech")+":"+(o.category==="STAGE"?"stage":"tech");
  function register(o:Offer){
    const scopes=o.status==="Postulé"&&scope(o)!=="job"?[(o.sectorId||"tech")+":tech",(o.sectorId||"tech")+":stage"]:[scope(o)];
    for(const k of identities(o))for(const s of scopes)seen.add(s+":"+k);
  }
  existing.forEach(register);
  const rank=(o:Offer)=>hiringRank(o)*10+contactRank(o.selectedEmail,o.category==="STAGE");
  return [...batch].sort((a,b)=>rank(b)-rank(a)).filter(o=>{
    if(identities(o).some(k=>seen.has(scope(o)+":"+k)))return false;
    register(o);
    return true;
  });
}

// Interleave independent sources so the first board cannot consume the entire scan.
export async function collectFeeds<T>(sources:Promise<T[]>[]){
  const batches=(await Promise.allSettled(sources)).map(r=>r.status==="fulfilled"?r.value:[]);
  const rows:T[]=[];
  for(let i=0;i<Math.max(0,...batches.map(b=>b.length));i++)
    for(const b of batches)if(i<b.length)rows.push(b[i]);
  return rows;
}
