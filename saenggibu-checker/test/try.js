const XLSX=require('xlsx'), fs=require('fs');
require('../app/rules.js'); const P=require('../app/parser.js'); const A=require('../app/analyzer.js');
const f=process.argv[2]; const res=P.parseFile(new Uint8Array(fs.readFileSync(f)), require('path').basename(f), XLSX);
const recs=[]; res.sheets.forEach(s=>{console.log('sheet',s.sheet,'area',s.area,s.areaSource,'roles',JSON.stringify(s.roles),'text',s.header[s.textCol],'n',s.records.length,s.note); recs.push(...s.records)});
const out=A.analyze(recs,{});
console.log(JSON.stringify(out.summary,null,0));
out.students.slice(0,40).forEach(st=>st.records.forEach(r=>r.issues.forEach(i=>console.log(st.label,'|',r.subject,'|',i.sev,i.title,'|',i.found))));
