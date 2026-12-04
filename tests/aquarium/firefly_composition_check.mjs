/** 作者：GPT / Codex（小典）；原插件 (C) 2026 Carinoasd。Offline geometry, not browser/production validation. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
const art=new URL('../../docs/aquarium/art/firefly-v1/',import.meta.url);
const data=JSON.parse(readFileSync(new URL('composition-data.json',art),'utf8'));
const engine=createRequire(import.meta.url)(fileURLToPath(new URL('composition-layout.js',art)));
const html=readFileSync(new URL('composition-lab.html',art),'utf8');
assert.deepEqual(JSON.parse(html.match(/<script id="composition-data" type="application\/json">([\s\S]*?)<\/script>/)[1]),data);
for(const path of ['composition-layout.js','composition-lab.js'])new vm.Script(readFileSync(new URL(path,art),'utf8'));
for(const match of html.matchAll(/\b(?:src|href)="([^"]+)"/g))assert.ok(existsSync(new URL(match[1],art)),match[1]);
for(const item of [...data.catalog,...data.fish,...data.backgrounds]){
  const raw=readFileSync(new URL(item.file,art));assert.equal(createHash('sha256').update(raw).digest('hex'),item.sha256,item.id+' source hash');
}
assert.equal(data.catalog.length,8);
function permutations(list){return list.length?list.flatMap((x,i)=>permutations(list.filter((_,j)=>j!==i)).map(tail=>[x,...tail])):[[]];}
let cases=0;
for(const preset of data.presets)for(const back of permutations(preset.back))for(const front of permutations(preset.front))for(const width of [360,880,1144]){
  const chosen={back,front},height=width*10/16;
  for(const mode of ['current','staggered']){
    const result=engine.layout(chosen,data.catalog,width,height,mode);cases++;
    assert.deepEqual(result.entries.filter(x=>x.layer==='back').map(x=>x.item),back);
    assert.deepEqual(result.entries.filter(x=>x.layer==='front').map(x=>x.item),front);
    for(const entry of result.entries){
      const b=entry.rect.visible;
      assert.ok(b.left>=-.001&&b.top>=-.001&&b.left+b.width<=width+.001&&b.top+b.height<=height+.001,entry.item+' clipping');
      assert.ok(entry.scale>=.88-.001,'readability scale');
      assert.equal(engine.occluded({...entry,layer:'back'},[{visible:b}],'visible'),false);
    }
    for(const layer of ['back','front']){
      const entries=result.entries.filter(x=>x.layer===layer);
      for(let i=1;i<entries.length;i++)assert.ok(entries[i].rect.visible.left>=entries[i-1].rect.visible.left+entries[i-1].rect.visible.width+width*.018-.001,'same-layer order/gap');
    }
    for(const time of [0,3,6,9,12])for(const count of [0,3,12]){
      const fish=engine.fishAt(time,count,width,height,data.fish,'cruise');
      assert.equal(fish.length,count);
      for(const f of fish){assert.ok(f.visible.left>=0&&f.visible.top>=0&&f.visible.left+f.visible.width<=width&&f.visible.top+f.visible.height<=height,'fish clipping');}
    }
  }
}
const chosen={back:data.presets[0].back,front:data.presets[0].front};
function orderedSubsets(list,prefix=[]){return [prefix,...(prefix.length<3?list.flatMap((x,i)=>orderedSubsets(list.filter((_,j)=>j!==i),[...prefix,x])):[])];}
const backs=orderedSubsets(data.catalog.filter(x=>x.geometry.default_layer==='back').map(x=>x.id));
const fronts=orderedSubsets(data.catalog.filter(x=>x.geometry.default_layer==='front').map(x=>x.id));
for(const back of backs)for(const front of fronts){
  const result=engine.layout({back,front},data.catalog,360,225,'staggered');cases++;
  assert.equal(result.entries.length,back.length+front.length);
  assert.deepEqual(result.entries.filter(x=>x.layer==='back').map(x=>x.item),back);
  assert.deepEqual(result.entries.filter(x=>x.layer==='front').map(x=>x.item),front);
  for(const entry of result.entries){const b=entry.rect.visible;assert.ok(b.left>=-.001&&b.top>=-.001&&b.left+b.width<=360.001&&b.top+b.height<=225.001,'arbitrary selection clipping');assert.ok(entry.scale>=.88-.001,'arbitrary selection readability');}
  for(const layer of ['back','front']){const entries=result.entries.filter(x=>x.layer===layer);for(let i=1;i<entries.length;i++)assert.ok(entries[i].rect.visible.left>=entries[i-1].rect.visible.left+entries[i-1].rect.visible.width+360*.018-.001,'arbitrary selection order/gap');}
}
const current=engine.layout(chosen,data.catalog,880,550,'current'),staggered=engine.layout(chosen,data.catalog,880,550,'staggered');
assert.equal(current.metrics.cross_layer_pairs,2);
assert.equal(staggered.metrics.cross_layer_pairs,0);
assert.ok(staggered.metrics.back_bbox_overlap_sum<current.metrics.back_bbox_overlap_sum);
assert.deepEqual(staggered,engine.layout(chosen,data.catalog,880,550,'staggered'),'deterministic result');
// A fish entirely in the transparent left margin must not dim the building in visible mode.
const shell=engine.layout({back:[],front:['building_shell_house']},data.catalog,768,480,'staggered').entries[0];
const margin=shell.rect.visible.left-shell.rect.sprite.left;
const probe={item:data.fish[0].id,flip:false,sprite:{left:shell.rect.sprite.left+margin*.15,top:shell.rect.visible.top+shell.rect.visible.height*.35,width:margin*.7,height:margin*.7}};
const meta=data.fish[0],b=meta.visible_bbox,s=probe.sprite;
probe.visible={left:s.left+b[0]/meta.size[0]*s.width,top:s.top+b[1]/meta.size[1]*s.height,width:(b[2]-b[0])/meta.size[0]*s.width,height:(b[3]-b[1])/meta.size[1]*s.height};
assert.equal(engine.occluded(shell,[probe],'canvas'),true);
assert.equal(engine.occluded(shell,[probe],'visible'),false);
assert.equal(engine.occluded(shell,[{visible:shell.rect.visible}],'visible'),true);
assert.equal(engine.occluded(shell,[{visible:shell.rect.visible}],'off'),false);
const bad=[()=>engine.layout(chosen,data.catalog,0,550,'staggered'),()=>engine.layout(chosen,data.catalog,NaN,550,'current'),
  ()=>engine.layout({back:['unknown'],front:[]},data.catalog,880,550,'staggered'),
  ()=>engine.layout({back:[],front:['building_shell_house','building_shell_house']},data.catalog,880,550,'staggered'),
  ()=>engine.layout({back:['building_shell_house'],front:[]},data.catalog,880,550,'staggered'),
  ()=>engine.layout({back:[],front:data.catalog.filter(x=>x.geometry.default_layer==='front').map(x=>x.id)},data.catalog,880,550,'staggered'),
  ()=>engine.layout(chosen,data.catalog,880,550,'unknown'),()=>engine.fishAt(0,13,880,550,data.fish,'cruise')];
bad.forEach(fn=>assert.throws(fn,RangeError));
const scenes=[];
function scene(id,name,preset,mode,width,count,time,route='cruise'){
  const height=width*10/16,result=engine.layout(preset,data.catalog,width,height,mode);
  const fish=engine.fishAt(time,count,width,height,data.fish,route);
  scenes.push({id,name,width,height,background:'green',mode,fade:'visible',entries:result.entries,metrics:result.metrics,fish,
    faded:result.entries.filter(x=>engine.occluded(x,fish,'visible')).map(x=>x.item)});
}
scene('current','现行排布参考 · 四建筑',data.presets[0],'current',768,3,0);
scene('staggered','错层候选 · 四建筑',data.presets[0],'staggered',768,3,0);
scene('mixed','六件混搭 · 新旧共用',data.presets[1],'staggered',768,3,0);
scene('crowded','12 条鱼 · 六件混搭',data.presets[1],'staggered',768,12,5.8);
scene('mobile-town','360px · 四建筑',data.presets[0],'staggered',360,3,0);
scene('mobile-mixed','360px · 六件 + 12 鱼',data.presets[1],'staggered',360,12,5.8);
scene('mobile-garden','360px · 轻布置',data.presets[2],'staggered',360,3,0);
for(const fade of ['canvas','visible'])scenes.push({id:'margin-'+fade,name:fade==='canvas'?'整画布判定 · 鱼在透明留白内也变淡':'主体框候选 · 透明留白不触发变淡',width:768,height:480,background:'green',mode:'probe',fade,entries:[shell],metrics:engine.metrics([shell],768,480),fish:[probe],faded:engine.occluded(shell,[probe],fade)?[shell.item]:[]});
scene('low-visible','实际主体框重叠 · 前景变淡候选',data.presets[0],'staggered',768,3,0,'low');
const lowVisible=scenes[scenes.length-1];assert.equal(lowVisible.faded.length,2);
scenes.push({...lowVisible,id:'low-off',name:'相同鱼位 · 关闭前景变淡',fade:'off',faded:[]});
const dir=new URL('qc/composition-20261106/',art);mkdirSync(dir,{recursive:true});
writeFileSync(new URL('layout-review.json',dir),JSON.stringify({author:data.author,status:'PASS-offline-geometry-not-browser',geometry_cases:cases,arbitrary_selection_cases:backs.length*fronts.length,negative_cases:bad.length,scope:'bbox layout and deterministic static-fish reference only; no runtime claims',baseline_cross_pairs:current.metrics.cross_layer_pairs,candidate_cross_pairs:staggered.metrics.cross_layer_pairs,scenes},null,2)+'\n');
console.log(`PASS: ${cases} geometry/order cases, ${bad.length} rejections, source hashes, transparent-margin and real-overlap probes. Current 2 cross-layer pairs -> candidate 0. Not browser testing.`);
