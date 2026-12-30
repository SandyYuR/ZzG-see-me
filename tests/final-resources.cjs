const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process'), crypto = require('node:crypto');

// 用同一个 ZIP 解析器列出并读取条目，避免系统 unzip 按本地编码重新匹配中文路径。
function readThemeArchive(archive) {
  const script = `
import base64, json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as skin:
    entries = [[item.filename, base64.b64encode(skin.read(item)).decode('ascii')]
               for item in skin.infolist() if not item.is_dir()]
    json.dump(entries, sys.stdout)
`;
  const output = cp.execFileSync('python3', ['-c', script, archive], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const entries = new Map();
  for (const [name, data] of JSON.parse(output)) {
    if (entries.has(name)) throw new Error('主题包条目重名：' + name);
    entries.set(name, Buffer.from(data, 'base64'));
  }
  return entries;
}

function collectFinalResources(assets) {
  const themes=[], icons=[], files=new Map();
  const put=(bytes,ext)=>{ const rel='data/theme-assets/'+crypto.createHash('sha256').update(bytes).digest('hex').slice(0,24)+ext; files.set(rel,bytes); return './'+rel; };
  for(const name of fs.readdirSync(path.join(assets,'skins')).filter(n=>n.endsWith('.tgskin')).sort()) {
    const archive=path.join(assets,'skins',name);
    const entries = readThemeArchive(archive);
    const list = [...entries.keys()];
    const read = entry => {
      if (!entries.has(entry)) throw new Error('主题包缺少条目：' + entry);
      return entries.get(entry);
    };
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
