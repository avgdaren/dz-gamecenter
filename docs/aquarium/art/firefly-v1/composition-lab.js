/* 作者：GPT / Codex（小典）；原插件 (C) 2026 Carinoasd。本地审图，无网络/购买/存档写入。 */
(function(){
  'use strict';
  var data=JSON.parse(document.getElementById('composition-data').textContent),engine=window.AquariumComposition;
  var el=function(id){return document.getElementById(id);},tank=el('tank'),selection={back:[],front:[]};
  var arrangement=null,objects=[],fishEls=[],playing=false,lastTime=null,clock=0,frameId=null;
  function button(text,fn,disabled){var b=document.createElement('button');b.type='button';b.textContent=text;b.disabled=!!disabled;b.addEventListener('click',fn);return b;}
  function currentPreset(){return data.presets.find(function(x){return x.id===el('preset').value;});}
  function reset(){var p=currentPreset();selection={back:p.back.slice(),front:p.front.slice()};el('message').textContent='';refreshSelection();rebuild();}
  function toggle(item){
    var layer=item.geometry.default_layer,index=selection[layer].indexOf(item.id);
    if(index>=0)selection[layer].splice(index,1);
    else if(selection[layer].length===3){el('message').textContent=(layer==='back'?'后景':'前景')+'已满三件，先收起一件再试摆。';return;}
    else selection[layer].push(item.id);
    el('message').textContent='';refreshSelection();rebuild();
  }
  function refreshSelection(){
    el('selection').replaceChildren();
    ['back','front'].forEach(function(layer){
      var host=document.createElement('div');host.className='layer';
      var title=document.createElement('div');title.className='layer-title';title.textContent=(layer==='back'?'后景':'前景')+' · '+selection[layer].length+' / 3';host.appendChild(title);
      selection[layer].forEach(function(id,index){
        var item=data.catalog.find(function(x){return x.id===id;}),row=document.createElement('div');row.className='slot';
        var name=document.createElement('span');name.className='name';name.textContent=item.name;row.appendChild(name);
        function move(delta){var list=selection[layer];[list[index],list[index+delta]]=[list[index+delta],list[index]];refreshSelection();rebuild();}
        var left=button('左移',function(){move(-1);},index===0),right=button('右移',function(){move(1);},index===selection[layer].length-1);
        left.setAttribute('aria-label',item.name+'左移');right.setAttribute('aria-label',item.name+'右移');
        row.appendChild(left);row.appendChild(right);row.appendChild(button('收起',function(){toggle(item);}));host.appendChild(row);
      });
      el('selection').appendChild(host);
    });
    el('catalog').replaceChildren();
    data.catalog.forEach(function(item){
      var on=selection.back.concat(selection.front).indexOf(item.id)>=0,card=document.createElement('article');card.className='catalog-card'+(on?' selected':'');
      var image=document.createElement('img');image.src=item.file;image.alt=item.name;image.loading='lazy';card.appendChild(image);
      var name=document.createElement('b');name.textContent=item.name;card.appendChild(name);
      var tag=document.createElement('small');tag.textContent=item.origin==='candidate'?'新建筑候选':'既有装饰';card.appendChild(tag);
      card.appendChild(button(on?'收起':'试摆',function(){toggle(item);}));el('catalog').appendChild(card);
    });
  }
  function rebuild(){
    var r=tank.getBoundingClientRect();if(!r.width||!r.height)return;
    try{arrangement=engine.layout(selection,data.catalog,r.width,r.height,el('layout').value);}catch(error){el('message').textContent='当前组合无法保持可读尺寸，请减少一件后重试。';return;}
    objects.forEach(function(x){x.element.remove();});objects=[];
    arrangement.entries.forEach(function(entry){
      var item=data.catalog.find(function(x){return x.id===entry.item;}),box=document.createElement('div'),s=entry.rect.sprite,v=entry.rect.visible,g=entry.rect.ground;
      box.className='object';box.style.left=s.left+'px';box.style.top=s.top+'px';box.style.width=s.width+'px';box.style.height=s.height+'px';box.style.zIndex=entry.layer==='front'?'5':'1';
      var shadow=document.createElement('span');shadow.className='ground-shadow';shadow.style.left=(g.x-s.left)+'px';shadow.style.top=(g.y-s.top)+'px';shadow.style.width=v.width*.7+'px';shadow.style.height=Math.max(2,v.width*.07)+'px';box.appendChild(shadow);
      var image=document.createElement('img');image.src=item.file;image.alt=item.name;box.appendChild(image);
      var bounds=document.createElement('span');bounds.className='bounds';bounds.style.left=(v.left-s.left)+'px';bounds.style.top=(v.top-s.top)+'px';bounds.style.width=v.width+'px';bounds.style.height=v.height+'px';box.appendChild(bounds);
      tank.appendChild(box);objects.push({entry:entry,element:box});
    });
    paintFish();
  }
  function paintFish(){
    if(!arrangement)return;
    var r=tank.getBoundingClientRect();if(!r.width||!r.height)return;
    var fish=engine.fishAt(clock,Number(el('count').value),r.width,r.height,data.fish,el('route').value);
    while(fishEls.length>fish.length)fishEls.pop().remove();
    fish.forEach(function(f,i){
      if(!fishEls[i]){var image=document.createElement('img');image.className='fish';image.alt='既有鱼游动参考';tank.appendChild(image);fishEls.push(image);}
      var image=fishEls[i],s=f.sprite,path=data.fish.find(function(x){return x.id===f.item;}).file;
      if(image.getAttribute('src')!==path)image.src=path;
      image.style.left=s.left+'px';image.style.top=s.top+'px';image.style.width=s.width+'px';image.style.height=s.height+'px';image.style.transform=f.flip?'scaleX(-1)':'';
    });
    var faded=0;
    objects.forEach(function(x){var hit=engine.occluded(x.entry,fish,el('fade').value);x.element.style.opacity=hit?'.42':'1';if(hit)faded++;});
    el('time-label').textContent=clock.toFixed(2)+' 秒';
    el('status').textContent=Math.round(r.width)+' × '+Math.round(r.height)+'px · 前后景框相交 '+arrangement.metrics.cross_layer_pairs+' 处 · 前景变淡 '+faded+' 件 · 仅为审图估算';
  }
  function setPlaying(on){if(frameId!==null)cancelAnimationFrame(frameId);frameId=null;playing=on;lastTime=null;el('play').textContent=on?'暂停参考':'播放游动参考';el('play').setAttribute('aria-pressed',String(on));if(on)frameId=requestAnimationFrame(tick);}
  function tick(now){frameId=null;if(!playing)return;if(lastTime!==null)clock=(clock+Math.min(.1,(now-lastTime)/1000))%12;lastTime=now;el('time').value=String(clock);paintFish();frameId=requestAnimationFrame(tick);}
  el('play').addEventListener('click',function(){setPlaying(!playing);});
  el('time').addEventListener('input',function(){setPlaying(false);clock=Number(this.value);paintFish();});
  el('preset').addEventListener('change',reset);el('reset').addEventListener('click',reset);
  el('layout').addEventListener('change',rebuild);
  ['count','route','fade'].forEach(function(id){el(id).addEventListener('change',paintFish);});
  el('width').addEventListener('change',function(){el('tank-shell').style.maxWidth=this.value==='fit'?'none':this.value+'px';rebuild();});
  el('background').addEventListener('change',function(){var bg=data.backgrounds.find(function(x){return x.id===el('background').value;});el('backdrop').src=bg.file;el('backdrop').alt=bg.name;});
  el('bounds').addEventListener('click',function(){var on=tank.classList.toggle('show-bounds');this.setAttribute('aria-pressed',String(on));this.textContent=on?'隐藏边界与泳道':'显示边界与泳道';});
  document.addEventListener('visibilitychange',function(){if(document.hidden)setPlaying(false);});
  window.addEventListener('resize',rebuild);if(typeof ResizeObserver==='function')new ResizeObserver(rebuild).observe(tank);
  reset();
}());
