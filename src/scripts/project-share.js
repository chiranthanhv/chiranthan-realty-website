(function(){
var shareCfg=JSON.parse(document.getElementById('shareData').textContent);
var base=shareCfg.baseUrl;
function fill(t,v){return t.replace(/\{(\w+)\}/g,function(_,k){return String(v[k]??'');});}
function shareData(btn){var id=btn.getAttribute('data-share-id');return{id:id,title:btn.getAttribute('data-share-title'),text:btn.getAttribute('data-share-text'),url:base+'/#'+id,story:base+fill(shareCfg.storyPathTemplate,{id:id})};}
function fallback(d){
 var old=document.querySelector('.shareOverlay');if(old)old.remove();
 var ov=document.createElement('div');ov.className='shareOverlay';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');ov.setAttribute('aria-label',fill(shareCfg.dialogAriaTemplate,{title:d.title}));
 var enc=encodeURIComponent,full=d.title+' — '+d.text+' '+d.url;
 var L=shareCfg.labels;
 ov.innerHTML='<div class="shareSheet"><button class="shareClose" aria-label="'+L.closeAriaLabel+'">&times;</button><img class="shareStoryImg" src="'+d.story+'" alt="'+fill(shareCfg.storyImageAltTemplate,{title:d.title})+'"><h3>'+fill(shareCfg.headingTemplate,{title:d.title})+'</h3><p>'+d.url+'</p><div class="shareGrid">'
 +'<button type="button" data-story>'+L.instagramStory+'</button>'
 +'<button type="button" data-copy>'+L.copyLink+'</button>'
 +'<a target="_blank" rel="noopener" href="https://wa.me/?text='+enc(full)+'">'+L.whatsapp+'</a>'
 +'<a target="_blank" rel="noopener" href="https://t.me/share/url?url='+enc(d.url)+'&text='+enc(d.title+' — '+d.text)+'">'+L.telegram+'</a>'
 +'<a target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text='+enc(d.title+' — '+d.text)+'&url='+enc(d.url)+'">'+L.x+'</a>'
 +'<a target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u='+enc(d.url)+'">'+L.facebook+'</a>'
 +'</div><p class="shareCopied" aria-live="polite"></p></div>';
 document.body.appendChild(ov);
 function close(){ov.remove();document.removeEventListener('keydown',esc);}
 function esc(e){if(e.key==='Escape')close();}
 document.addEventListener('keydown',esc);
 ov.addEventListener('click',function(e){if(e.target===ov||e.target.closest('.shareClose'))close();});
 ov.querySelector('[data-story]').addEventListener('click',function(){
   var msg=ov.querySelector('.shareCopied');msg.textContent=shareCfg.messages.preparingStory;
   fetch(d.story).then(function(r){return r.blob();}).then(function(svgBlob){return new Promise(function(res,rej){var img=new Image();img.onload=function(){var c=document.createElement('canvas');c.width=1080;c.height=1920;c.getContext('2d').drawImage(img,0,0,1080,1920);c.toBlob(function(b){b?res(b):rej(new Error('convert'));},'image/jpeg',0.92);};img.onerror=rej;img.src=URL.createObjectURL(svgBlob);});}).then(function(blob){
     var file=new File([blob],d.id+'-story.jpg',{type:'image/jpeg'});
     if(navigator.canShare&&navigator.canShare({files:[file]})){
       return navigator.share({files:[file],title:d.title,text:d.title+' - '+d.text+' '+d.url}).then(function(){msg.textContent=fill(shareCfg.messages.chooseInstagramTemplate,{url:d.url});});
     }
     var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=d.id+'-story.jpg';document.body.appendChild(a);a.click();a.remove();
     if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(d.url);
     msg.textContent=shareCfg.messages.storyDownloaded;
   }).catch(function(e){if(e&&e.name==='AbortError'){msg.textContent='';return;}
     var a=document.createElement('a');a.href=d.story;a.download=d.id+'-story.jpg';document.body.appendChild(a);a.click();a.remove();
     msg.textContent=fill(shareCfg.messages.storyDownloadingTemplate,{url:d.url});});
 });
 ov.querySelector('[data-copy]').addEventListener('click',function(){
   var done=function(){ov.querySelector('.shareCopied').textContent=shareCfg.messages.linkCopied;};
   if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(d.url).then(done,function(){window.prompt(shareCfg.messages.copyPrompt,d.url);});}
   else window.prompt(shareCfg.messages.copyPrompt,d.url);
 });
 ov.querySelector('.shareClose').focus();
}
document.querySelectorAll('.shareBtn').forEach(function(btn){
 btn.addEventListener('click',function(){
  var d=shareData(btn);
  fallback(d);
 });
});
function openProject(){
 var id=(location.hash||'').slice(1);
 var ids=[...document.querySelectorAll('.shareBtn')].map(function(b){return b.getAttribute('data-share-id');});
 if(ids.indexOf(id)<0)return;
 var card=document.getElementById(id);if(!card)return;
 card.style.display='';
 setTimeout(function(){card.scrollIntoView({behavior:'smooth',block:'start'});card.classList.add('share-target');setTimeout(function(){card.classList.remove('share-target');},2800);},250);
}
window.addEventListener('hashchange',openProject);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',openProject);else openProject();
})();
