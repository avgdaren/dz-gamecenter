/* 作者：GPT / Codex（小典）；原插件 (C) 2026 Carinoasd。
 * Local art study only. Geometry estimates, no purchases/saves/network/production changes.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('../../../../source/plugin/gamecenter/games/aquarium/decor-layout.js'));
  else root.AquariumComposition=factory(root.AquariumDecorLayout);
}(typeof globalThis!=='undefined'?globalThis:this,function(geometry){
  'use strict';
  function area(r){return Math.max(0,r.width)*Math.max(0,r.height);}
  function intersection(a,b){return Math.max(0,Math.min(a.left+a.width,b.left+b.width)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.top+a.height,b.top+b.height)-Math.max(a.top,b.top));}
  function metrics(entries,width,height){
    var pairs=0,overlap=0,roof=0,roofs=0;
    var backs=entries.filter(function(x){return x.layer==='back';}),fronts=entries.filter(function(x){return x.layer==='front';});
    backs.forEach(function(back){
      var b=back.rect.visible,top={left:b.left,top:b.top,width:b.width,height:b.height*.45},covered=0;
      fronts.forEach(function(front){var hit=intersection(b,front.rect.visible);if(hit>1e-6)pairs++;overlap+=hit/area(b);covered+=intersection(top,front.rect.visible)/area(top);});
      roof+=covered;if(covered>.01)roofs++;
    });
    var lane={left:width*.32,top:height*.18,width:width*.36,height:height*.48};
    var intrusion=entries.reduce(function(n,x){return n+intersection(lane,x.rect.visible)/area(lane);},0);
    return {cross_layer_pairs:pairs,back_bbox_overlap_sum:overlap,back_top45_overlap_sum:roof,
      back_tops_obscured:roofs,swim_lane_bbox_intrusion:intrusion};
  }
  function candidates(items,layer,width,height){
    if(!items.length)return [{entries:[],cost:0}];
    var arranged=geometry.arrange(items.map(function(x){return x.geometry;}),width,height);
    var targets=items.length===1?[items[0].geometry.preferred_x[0]]:
      items.length===2?(layer==='back'?[.13,.87]:[.33,.67]):[.15,.5,.85];
    var groups=[];
    [1,.94,.88].forEach(function(sizeFactor){
      var choices=items.map(function(item,i){
        var spec=Object.assign({},item.geometry,{visible_width_ratio:item.geometry.visible_width_ratio*arranged[i].scale*sizeFactor});
        var probe=geometry.rect(spec,width,height,.5),offset=probe.visible.left+probe.visible.width/2-width/2;
        var centers=[-.16,-.08,0,.08,.16].map(function(d){return targets[i]+d;});
        if(items.length===1)centers=centers.concat([.13,.5,.87]);
        return Array.from(new Set(centers)).sort(function(a,b){return a-b;}).map(function(center){
          var x=center-offset/width,r=geometry.rect(spec,width,height,x);
          return {item:item.id,layer:layer,scale:arranged[i].scale*sizeFactor,rect:r,center:center};
        }).filter(function(x){var b=x.rect.visible;return b.left>=width*.035-1e-6&&b.left+b.width<=width*.965+1e-6&&b.top>=height*.035-1e-6&&b.top+b.height<=height+1e-6;});
      });
      var plans=[];
      function visit(index,entries,cost){
        if(index===items.length){plans.push({entries:entries,cost:cost+(1-sizeFactor)*.6});return;}
        choices[index].forEach(function(entry){
          var prev=entries[entries.length-1];
          if(prev&&entry.rect.visible.left<prev.rect.visible.left+prev.rect.visible.width+width*.018-1e-6)return;
          visit(index+1,entries.concat([entry]),cost+Math.pow(entry.center-targets[index],2));
        });
      }
      visit(0,[],0);
      plans.sort(function(a,b){return a.cost-b.cost;});
      groups=groups.concat(plans.slice(0,12));
    });
    if(!groups.length)throw new RangeError('No readable arrangement fits this selection');
    return groups;
  }
  function layout(selection,catalog,width,height,mode){
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw new RangeError('Invalid canvas');
    if(mode!=='current'&&mode!=='staggered')throw new RangeError('Unknown placement mode');
    var ids=[],layers={};
    ['back','front'].forEach(function(layer){
      if(!Array.isArray(selection[layer])||selection[layer].length>3)throw new RangeError('At most three items per layer');
      layers[layer]=selection[layer].map(function(id){
        var item=catalog.find(function(x){return x.id===id;});
        if(!item||ids.indexOf(id)>=0||item.allowed_layers.indexOf(layer)<0)throw new RangeError('Unknown, duplicate or unsupported decor');
        ids.push(id);return item;
      });
    });
    if(mode==='current'){
      var entries=[];
      ['back','front'].forEach(function(layer){geometry.arrange(layers[layer].map(function(x){return x.geometry;}),width,height).forEach(function(x,i){entries.push({item:layers[layer][i].id,layer:layer,scale:x.scale,rect:x.rect});});});
      return {mode:mode,entries:entries,metrics:metrics(entries,width,height)};
    }
    var backs=candidates(layers.back,'back',width,height),fronts=candidates(layers.front,'front',width,height),best=null;
    backs.forEach(function(back){fronts.forEach(function(front){
      var entries=back.entries.concat(front.entries),m=metrics(entries,width,height);
      var score=back.cost+front.cost+m.back_bbox_overlap_sum*3+m.back_top45_overlap_sum*12+m.swim_lane_bbox_intrusion*.25;
      if(!best||score<best.score-1e-10)best={mode:mode,score:score,entries:entries,metrics:m};
    });});
    return best;
  }
  function fishAt(time,count,width,height,fish,profile){
    if(!Number.isFinite(time)||!Number.isInteger(count)||count<0||count>12||!fish.length)throw new RangeError('Invalid fish reference');
    var result=[];
    for(var i=0;i<count;i++){
      var item=fish[i%fish.length],w=width*.10,h=w*item.size[1]/item.size[0];
      var x=count===3?[.34,.56,.72][i]:.14+(i%4)*.24;
      var y=count===3?[.28,.41,.23][i]:.20+Math.floor(i/4)*.19;
      x=Math.max(.07,Math.min(.93,x+.11*Math.sin(time*.52+i*.9)));
      y=Math.max(.13,Math.min(.88,y+.16*Math.sin(time*.73+i*.8)));
      if(profile==='low')y=.79+.035*Math.sin(time+i);
      var flip=i%2===1,b=item.visible_bbox;
      var left=x*width-w/2,top=y*height-h/2;
      result.push({item:item.id,flip:flip,sprite:{left:left,top:top,width:w,height:h},
        visible:{left:left+(flip?item.size[0]-b[2]:b[0])/item.size[0]*w,top:top+b[1]/item.size[1]*h,
          width:(b[2]-b[0])/item.size[0]*w,height:(b[3]-b[1])/item.size[1]*h}});
    }
    return result;
  }
  function occluded(entry,fish,mode){
    if(mode!=='canvas'&&mode!=='visible'&&mode!=='off')throw new RangeError('Unknown fade mode');
    if(entry.layer!=='front'||mode==='off')return false;
    var box=mode==='canvas'?entry.rect.sprite:entry.rect.visible;
    return fish.some(function(x){return intersection(box,x.visible)>0;});
  }
  return {layout:layout,metrics:metrics,fishAt:fishAt,occluded:occluded,intersection:intersection};
}));
