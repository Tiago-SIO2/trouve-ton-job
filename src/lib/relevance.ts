import type {UserProfile} from "./types";
import {getSectorConfig} from "./sectors";
import type {Offer} from "./types";

const catalog = [
  "PHP","Symfony","Laravel","WordPress","WooCommerce","PrestaShop","Shopify","Python","Django","Flask",
  "JavaScript","TypeScript","React","Vue","Angular","Next","Node","Java","Spring","Kotlin","Swift","Flutter",
  "SQL","MySQL","PostgreSQL","MongoDB","Docker","Git","HTML","CSS","Tailwind","API","REST","GraphQL",
  "Zapier","Airtable","Figma","Linux","AWS","Azure","Ruby","Rust","Go","C#","C++",".NET","Power BI","Excel"
];
const aliases:Record<string,string> = {js:"JavaScript",ts:"TypeScript",nodejs:"Node",vuejs:"Vue",nextjs:"Next",reactjs:"React",postgres:"PostgreSQL",html5:"HTML",css3:"CSS",gitlab:"Git",github:"Git"};
for(const name of catalog) aliases[name.toLowerCase()]=name;
const extra = ["SEO","SEA","Google Ads","Google Analytics","GA4","CRM","Canva","Meta Ads","Social Media","Copywriting","Notion","Marketing","Sourcing","Recrutement","Paie","SIRH","Onboarding","Formation","Droit social","HubSpot","Salesforce","Vente","Prospection","Négociation","VBA","Comptabilité","Audit","Reporting","SAP","Finance","Gestion de projet","Scrum","Agile","Jira","UX","UI","Photoshop","Illustrator","InDesign","Prototypage","PowerShell","Windows Server","Réseau","Support","Cloud","Juridique","Contrats","RGPD","Conformité","Qualité","Logistique","Production","Maintenance","Hôtellerie","Accueil","Tourisme","Événementiel","Anglais","Design","Communication"];
export function fold(value:string){
  return " "+value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9+#]+/g," ").trim()+" ";
}
export function skills(text:string){
  const words=text.toLowerCase().replace(/\b(node|vue|next|react)\.js\b/g,"$1").match(/power bi|\.net\b|\bc(?:#|\+\+)|[a-z0-9]+/g)||[];
  return Array.from(new Set(words.map(w=>aliases[w]).filter(v=>typeof v==="string")));
}

export function detectedSkills(text:string){
  const norm = fold(text);
  return Array.from(new Set([...skills(text), ...extra.filter(v=>norm.includes(fold(v)))]));
}

type Target={title:string;tags?:string[];mission?:string;sectorId?:string};
export function compareSkills(o:Target,profile?:UserProfile){
  const cfg=getSectorConfig(profile?.sectorId || o.sectorId);
  const own=[...(profile?.skills||[]),profile?.cvText,...(profile?.projects||[]),
    ...(profile?.experiences||[]).map(x=>x.role+" "+x.impact)].join(" ").trim();
  const cv=profile ? own : cfg.defaultSkills.join(" ");
  const words=[...extra,...cfg.defaultSkills,...(profile?.skills||[])].flatMap(x=>x.split(/[,/()&]+/)).map(x=>x.trim()).filter(x=>x.length>1);
  function extract(text:string){
    const normalized=fold(text);
    return new Map([...skills(text),...words.filter(x=>normalized.includes(fold(x)))].map(x=>[fold(x),x]));
  }
  const known=extract(cv);
  const required=extract([o.title,o.mission,...(o.tags||[])].join(" "));
  const matched:string[]=[],missing:string[]=[];
  required.forEach((v,k)=>(known.has(k)?matched:missing).push(v));
  const score=Math.round(100*(matched.length+1)/(required.size+2));
  const reason=required.size?matched.length+" sur "+required.size+" compétences de la fiche retrouvées dans "+(profile?"ton profil":"le profil type "+cfg.shortLabel)+"."+(missing.length?" À vérifier : "+missing.slice(0,5).join(", ")+".":""):"Compétences non précisées. Score neutre.";
  const examples=[...(profile?.projects||[]),...(profile?.experiences||[]).map(x=>x.role+" · "+x.company+" · "+x.impact)];
  const rank=(line:string)=>matched.filter(x=>fold(line).includes(fold(x))).length;
  const example=examples.sort((a,b)=>rank(b)-rank(a))[0];
  return {matched,missing,score,reason,example};
}
export function evidence(o:Target,profile?:UserProfile){
  const {matched,missing,example}=compareSkills(o,profile);
  return JSON.stringify({poste:o.title,missions:o.mission?.slice(0,1100),commun:matched,nonConfirme:missing,exemple:example});
}

export function contactRank(email:string,stage:boolean){
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return -1;
  const name=email.toLowerCase().split("@")[0];
  if(/^(?:no[._-]?reply|nepasrepondre|rgpd|dpo|privacy|abuse|support|factur|compta|commercial|sales|presse|webmaster|service.client|sav|juridique)/.test(name))return -1;
  if(/^(stages?|alternances?|apprentissage|internships?)(?:[._-]|$)/.test(name))
    return (/^(stage|internship)/.test(name)===stage)?6:-1;
  if(/(?:^|[._-])(rh|drh|hr|recrutement[s]?|recruitment|careers?|carrieres?|jobs?|talents?|campus|candidatures?|ecoles)(?:[._-]|$)/.test(name))return 5;
  if(/^(cto|tech|engineering|dev|direction|lead)$/.test(name))return 4;
  if(/^[a-z]+[._-][a-z]+$/.test(name))return 3;
  return 1;
}

export function hiringRank(o:Offer){
  if(o.listingState==="active" && Date.now()-Date.parse(o.checkedAt||"")<86400000)return 3;
  if(o.publishedAt && Date.now()-Date.parse(o.publishedAt)>45*86400000)return 0;
  if(o.mission || o.publishedAt || /^(ft-|hw-|adzuna-)/.test(o.id))return 2;
  return o.lbaUrl || contactRank(o.selectedEmail,o.category==="STAGE")>=5 ? 1:0;
}
