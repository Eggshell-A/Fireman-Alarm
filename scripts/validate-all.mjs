// Legacy checks write JSON to docs. Keep all outputs and builds in a disposable copy.
import {cpSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const work=mkdtempSync(join(tmpdir(),'fire-rota-tests-'));
const report={
 version:JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version,
 started:new Date().toISOString(),platform:process.platform,arch:process.arch,node:process.version,checks:[]
};
function check(name,args){
 const result=spawnSync(process.execPath,args,{cwd:work,encoding:'utf8',timeout:150000,env:{...process.env,NO_COLOR:'1'}});
 const output=[result.stdout,result.stderr,result.error?.message].filter(Boolean).join('\n');
 const pass=result.status===0;
 const tests=output.match(/(?:ℹ|#) tests (\d+)/)?.[1];
 report.checks.push({name,pass,tests:tests?Number(tests):undefined,output:output.trim().slice(-2400)});
 console.log(pass?'PASS':'FAIL',name,tests??'');
 if(!pass){process.exitCode=1;console.error(output.slice(-2400));}
 return pass;
}
try{
 for(const file of ['src','scripts','server','public','package.json','tsconfig.json','vite.config.ts','index.html','capacitor.config.ts','wrangler.toml']){
  cpSync(join(root,file),join(work,file),{recursive:true});
 }
 mkdirSync(join(work,'docs'));
 symlinkSync(join(root,'node_modules'),join(work,'node_modules'),'dir');
 const types=check('TypeScript',['node_modules/typescript/bin/tsc','--noEmit','--noUnusedLocals','--noUnusedParameters']);
 const build=check('Vite PWA',['node_modules/vite/bin/vite.js','build']);
 for(const file of readdirSync(join(work,'scripts')).filter(f=>/^validate(?:-.*)?\.ts$/.test(f)).sort()){
  check(file,['--import','tsx','scripts/'+file]);
 }
 check('server',['--test',...readdirSync(join(work,'server')).filter(f=>f.endsWith('.test.mjs')).sort().map(f=>'server/'+f)]);
 if(types&&build&&process.argv.includes('--browser'))check('Chrome PWA',['scripts/check-alarm-ui.mjs']);
}finally{
 rmSync(work,{recursive:true,force:true});
 report.completed=new Date().toISOString();
 report.passed=report.checks.filter(c=>c.pass).length;
 console.log(report.passed+'/'+report.checks.length+' checks passed');
 if(process.env.FIREMAN_TEST_REPORT)writeFileSync(resolve(process.env.FIREMAN_TEST_REPORT),JSON.stringify(report,null,2)+'\n');
}
