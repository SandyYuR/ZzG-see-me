const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process'), crypto = require('node:crypto');
function collectFinalResources(assets) {
  const themes=[], icons=[], files=new Map();
  const put=(bytes,ext)=>{ const rel='data/theme-assets/'+crypto.createHash('sha256').update(bytes).digest('hex').slice(0,24)+ext; files.set(rel,bytes); return './'+rel; };
  for(const name of fs.readdirSync(path.join(assets,'skins')).filter(n=>n.endsWith('.tgskin')).sort()) {
    const archive=path.join(assets,'skins',name);
    const list=JSON.parse(cp.execFileSync('python3',['-c','import zipfile,json,sys; print(json.dumps(zipfile.ZipFile(sys.argv[1]).namelist()))',archive],{encoding:'utf8'}));
    const read=p=>cp.execFileSync('unzip',['-p',archive,p],{maxBuffer:64*1024*1024});
    const manifest=JSON.parse(read('manifest.json'));
    const icon=manifest.iconTheme?JSON.parse(read(manifest.iconTheme.entry)):null;
    if(icon) icons.push(icon);
    const fontSet=manifest.fontSet?JSON.parse(read(manifest.fontSet.entry)):null;
    const fontFiles={};
    for(const p of list.filter(p=>/\.(otf|ttf|ttc|otc)$/i.test(p))) fontFiles[path.basename(p)]=put(read(p),path.extname(p));
    // Keep the native archive identity and every attachment, not just flattened preview URLs.
    const staticAssets=Object.fromEntries(list.filter(p=>!p.endsWith('/')).map(p=>[p,put(read(p),path.extname(p))]));
    for(const definition of [manifest.themeEntry,manifest.darkThemeEntry].filter(Boolean)) {
      const raw=JSON.parse(read(definition)); const dir=path.posix.dirname(definition);
      const resources={};
      for(const p of list.filter(p=>p.startsWith(dir+'/')&&!p.endsWith('.json')&&!p.endsWith('/'))) resources[p.slice(dir.length+1)]=put(read(p),path.extname(p));
      themes.push({ ...raw, file:name+':'+definition,
        themeArchive:{id:'builtin-bundle-'+name,definitionPath:definition,manifest,staticAssets,assets:{},references:{}},
        previewResources:{ ...(icon?{iconTheme:icon}:{}), ...(fontSet?{fontSet,fontFiles}:{}), surfaces:resources } });
    }
  }
  return {themes,icons,files};
}
module.exports={collectFinalResources};
