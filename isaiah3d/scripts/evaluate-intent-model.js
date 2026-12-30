'use strict';
const fs = require('node:fs');
const path = require('node:path');
const model = require('../lib/intent-model.json');
const { classifyIntent } = require('../lib/intent-classifier');
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/intent-training.json'), 'utf8'));
let validationCorrect=0, validationTotal=0, testCorrect=0, testTotal=0;
const confusion={};
for(const row of data.examples.filter(x=>x.split==='validation'||x.split==='test')){
 const result=classifyIntent(row.text), ok=result.intent===row.intent;
 if(row.split==='validation'){validationTotal++;if(ok)validationCorrect++;}
 else{testTotal++;if(ok)testCorrect++;}
 const key=row.intent+' -> '+result.intent;confusion[key]=(confusion[key]||0)+1;
}
const report={modelFormat:model.format,trainingExamples:model.trainingExamples,validation:{correct:validationCorrect,total:validationTotal,accuracy:validationCorrect/validationTotal},heldOutTest:{correct:testCorrect,total:testTotal,accuracy:testCorrect/testTotal},confusion};
process.stdout.write(JSON.stringify(report,null,2)+'\n');
if(testCorrect<Math.ceil(testTotal*0.65))process.exitCode=1;
