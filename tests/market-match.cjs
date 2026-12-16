const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const modules = new Map();

function load(file) {
  if (modules.has(file)) return modules.get(file);
  const exports = {};
  modules.set(file, exports);
  const text = fs.readFileSync(file, "utf8");
  const code = ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  new Function("exports", "require", code)(exports, name => {
    if (name.startsWith("@/")) return load(path.join(root, "src", name.slice(2) + ".ts"));
    if (name.startsWith(".")) return load(path.resolve(path.dirname(file), name + ".ts"));
    return require(name);
  });
  return exports;
}

const { matchesMarketProfile, matchesMarketRole } = load(path.join(root, "src/lib/market-match.ts"));
const { SECTOR_LIST, normalizeSectorId } = load(path.join(root, "src/lib/sectors.ts"));
const { readPosting, uniqueDiscoveries, freshListings } = load(path.join(root, "src/lib/listings.ts"));
const samples = [
  ["tech", "Développeuse web full stack", "Développement logiciel React"],
  ["cyber", "Analyste SOC", "Cybersécurité et supervision SIEM"],
  ["infra", "Technicien support informatique", "Helpdesk et support IT"],
  ["marketing", "Community manager", "Communication et social media"],
  ["commerce", "Business developer", "Prospection et vente"],
  ["finance", "Contrôleur de gestion", "Finance et contrôle de gestion"],
  ["rh", "Gestionnaire paie", "Paie et administration du personnel"],
  ["design", "Product designer UX", "UX, maquettage et graphisme"],
  ["product", "Data analyst", "Analyse de données Power BI"],
  ["industrie", "Acheteur supply chain", "Approvisionnement et logistique"],
  ["juridique", "Juriste droit des affaires", "Contrats et droit des affaires"],
  ["hospitality", "Chargée événementiel", "Organisation événementielle et tourisme"],
  ["software", "Software Engineer", "Ingénierie logicielle et développement backend"]
];
assert.deepEqual(samples.map(row => row[0]).sort(), SECTOR_LIST.map(item => item.id).sort());

for (const [index, [sectorId, targetRole, mission]] of samples.entries()) {
  const unrelated = samples[(index + 1) % samples.length][1];
  for (const contract of ["TECH", "STAGE"]) {
    const prefix = contract === "TECH" ? "Alternance" : "Stage";
    const profile = { sectorId, targetRole };
    const accepted = { id: "real-" + index, sectorId, category: contract, title: prefix + " — " + targetRole, mission };
    assert(matchesMarketProfile(accepted, profile, contract), targetRole + " accepté");
    assert(!matchesMarketProfile({ ...accepted, title: prefix + " — " + unrelated, mission: mission }, profile, contract), targetRole + " ne doit pas accepter " + unrelated);
    assert(!matchesMarketProfile({ ...accepted, category: "STUDENT_JOB" }, profile, contract));
    assert(!matchesMarketProfile({ ...accepted, id: "seed-example" }, profile, contract));
    assert(!matchesMarketProfile({ ...accepted, listingState: "expired" }, profile, contract));
    assert(!matchesMarketProfile({ ...accepted, validThrough: "2000-01-01" }, profile, contract));
    assert(!matchesMarketProfile({ ...accepted, title: (contract === "TECH" ? "Stage" : "Alternance") + " — " + targetRole }, profile, contract));
    assert(!matchesMarketProfile({ ...accepted, sectorId: samples[(index + 1) % samples.length][0] }, profile, contract));
    assert(matchesMarketRole({ title: "Assistant", mission }, sectorId, targetRole), "mission pertinente sous un titre généraliste");
  }
}

assert(!matchesMarketRole({ title: "Consultant pentest" }, "cyber", "Analyste SOC"));
assert(!matchesMarketRole({ title: "Business Developer - Ingénieur d’Affaires - IT & Cybersécurité en alternance" }, "cyber", "Analyste SOC"));
assert(!matchesMarketRole({ title: "Stage développeur iOS" }, "tech", "Développeur web full stack"));
assert(!matchesMarketRole({ title: "Chef de secteur Trade Marketing" }, "marketing", "Community manager"));
assert(matchesMarketRole({ title: "Chargé de communication", mission: "Animer les réseaux sociaux" }, "marketing", "Community manager"));
assert(!matchesMarketProfile({ id:"hw-123", category:"TECH", title:"Magasinier Logistique" }, { sectorId:"industrie" }, "TECH"));
assert(matchesMarketProfile({ id:"hw-123", category:"TECH", title:"Assistant achats", sourceContract:"TECH" }, { sectorId:"industrie" }, "TECH"));
assert(!matchesMarketRole({ title: "Assistant comptable" }, "finance", "Analyste financier"));
assert(!matchesMarketRole({ title: "Responsable administratif et financier" }, "finance", "Contrôleur de gestion"));
assert(!matchesMarketRole({ title: "Motion designer" }, "design", "Product designer UX"));
assert(!matchesMarketRole({ title: "Développement commercial" }, "tech", "Développeur web"));
assert.equal(normalizeSectorId("Software Engineering · Génie logiciel"), "software");
assert(matchesMarketRole({ title: "Stage de fin d’études - Software Engineering" }, "software", "Software Engineer"));
assert(matchesMarketRole({ title: "Alternance développeuse C++" }, "software", "Software Engineer"));
assert(matchesMarketRole({ title: "Stage QA - automatisation des tests" }, "software", "Ingénieur tests logiciels"));
assert(!matchesMarketRole({ title: "Stage intégrateur WordPress" }, "software", "Software Engineer"));
const posting=readPosting('<script type="application/ld+json">'+JSON.stringify({
  "@type":"JobPosting", hiringOrganization:{name:"Entreprise fictive"}, jobLocation:[{address:{addressLocality:"Lyon",postalCode:"69002"}}],
  description:"<p>Audit financier</p>",validThrough:"2090-10-12"
})+'</script>');
assert.equal(posting.location,"Lyon 69002");
assert.equal(posting.company,"Entreprise fictive");
assert.equal(posting.mission,"Audit financier");
assert.equal(posting.listingState,"active");

const sample={id:"a",category:"STAGE",sectorId:"finance",company:"Entreprise fictive",title:"Stage Audit financier",domain:"example.invalid",location:"Lyon",selectedEmail:"contact@example.invalid"};
assert.equal(uniqueDiscoveries([sample,{...sample,id:"b"}],[]).length,1);
assert.equal(uniqueDiscoveries([sample,{...sample,id:"b",category:"TECH"}],[]).length,2);
assert.equal(uniqueDiscoveries([sample],[{...sample,id:"old",status:"Postulé"}]).length,0);
freshListings([{ ...sample, validThrough:"2000-01-01" }]).then(offers=>{
 assert.equal(offers.length,0);
 console.log(`${samples.length * 2} parcours de filière et contrat, filtrage des exemples, des annonces hors profil, expirées et doublons, données source vérifiés.`);
}).catch(err=>{console.error(err.message);process.exitCode=1;});
