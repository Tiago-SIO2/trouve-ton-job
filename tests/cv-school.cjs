const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const source = fs.readFileSync("src/lib/cv-school.ts", "utf8");
const out = {};
new Function("exports", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(out);
const { extractCvSchool } = out;

assert.equal(extractCvSchool("Formation\nBachelor Web et IA\nEFREI Bordeaux\nCompétences\nReact"), "EFREI");
assert.equal(extractCvSchool("École / Université : IAE Lyon"), "IAE Lyon");
assert.equal(extractCvSchool("Établissement : Ancienne école\nÉcole actuelle : EFREI Bordeaux"), "EFREI Bordeaux");
assert.equal(extractCvSchool("Formation\nUniversité de Nantes\nExpériences professionnelles\nStage chez Epitech"), "Université de Nantes");
assert.equal(extractCvSchool("Formation\nEFREI\nKEDGE"), "");
assert.equal(extractCvSchool("Expériences\nStage chez EFREI\nCompétences\nJavaScript"), "");
console.log("Extraction de l’école : 6 cas vérifiés.");
