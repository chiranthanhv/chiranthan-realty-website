(function(){
var base='https://chiranthanrealty.venthancs.com';
function shareData(btn){var id=btn.getAttribute('data-share-id');return{id:id,title:btn.getAttribute('data-share-title'),text:btn.getAttribute('data-share-text'),url:base+'/#'+id,story:base+'/story/'+id+'-story.svg'};}
function fallback(d){
 var old=document.querySelector('.shareOverlay');if(old)old.remove();
 var ov=document.createElement('div');ov.className='shareOverlay';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');ov.setAttribute('aria-label','Share '+d.title);
 var enc=encodeURIComponent,full=d.title+' — '+d.text+' '+d.url;
 ov.innerHTML='<div class="shareSheet"><button class="shareClose" aria-label="Close share menu">&times;</button><img class="shareStoryImg" src="'+d.story+'" alt="'+d.title+' Instagram Story preview"><h3>Share '+d.title+'</h3><p>'+d.url+'</p><div class="shareGrid">'
 +'<button type="button" data-story>Instagram Story</button>'
 +'<button type="button" data-copy>Copy Link</button>'
 +'<a target="_blank" rel="noopener" href="https://wa.me/?text='+enc(full)+'">WhatsApp</a>'
 +'<a target="_blank" rel="noopener" href="https://t.me/share/url?url='+enc(d.url)+'&text='+enc(d.title+' — '+d.text)+'">Telegram</a>'
 +'<a target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text='+enc(d.title+' — '+d.text)+'&url='+enc(d.url)+'">X</a>'
 +'<a target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u='+enc(d.url)+'">Facebook</a>'
 +'</div><p class="shareCopied" aria-live="polite"></p></div>';
 document.body.appendChild(ov);
 function close(){ov.remove();document.removeEventListener('keydown',esc);}
 function esc(e){if(e.key==='Escape')close();}
 document.addEventListener('keydown',esc);
 ov.addEventListener('click',function(e){if(e.target===ov||e.target.closest('.shareClose'))close();});
 ov.querySelector('[data-story]').addEventListener('click',function(){
   var msg=ov.querySelector('.shareCopied');msg.textContent='Preparing story image...';
   fetch(d.story).then(function(r){return r.blob();}).then(function(svgBlob){return new Promise(function(res,rej){var img=new Image();img.onload=function(){var c=document.createElement('canvas');c.width=1080;c.height=1920;c.getContext('2d').drawImage(img,0,0,1080,1920);c.toBlob(function(b){b?res(b):rej(new Error('convert'));},'image/jpeg',0.92);};img.onerror=rej;img.src=URL.createObjectURL(svgBlob);});}).then(function(blob){
     var file=new File([blob],d.id+'-story.jpg',{type:'image/jpeg'});
     if(navigator.canShare&&navigator.canShare({files:[file]})){
       return navigator.share({files:[file],title:d.title,text:d.title+' - '+d.text+' '+d.url}).then(function(){msg.textContent='Choose Instagram, then Story. Add the link sticker: '+d.url;});
     }
     var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=d.id+'-story.jpg';document.body.appendChild(a);a.click();a.remove();
     if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(d.url);
     msg.textContent='Story image downloaded and link copied. Open Instagram > Story > upload this image > add Link sticker and paste the link.';
   }).catch(function(e){if(e&&e.name==='AbortError'){msg.textContent='';return;}
     var a=document.createElement('a');a.href=d.story;a.download=d.id+'-story.jpg';document.body.appendChild(a);a.click();a.remove();
     msg.textContent='Story image downloading. Open Instagram > Story > upload it > add Link sticker: '+d.url;});
 });
 ov.querySelector('[data-copy]').addEventListener('click',function(){
   var done=function(){ov.querySelector('.shareCopied').textContent='Link copied. Paste it in any chat, story or post.';};
   if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(d.url).then(done,function(){window.prompt('Copy this project link:',d.url);});}
   else window.prompt('Copy this project link:',d.url);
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
 if(['mysthala','myscape','mydhama','myvista','slv-enclave'].indexOf(id)<0)return;
 var card=document.getElementById(id);if(!card)return;
 card.style.display='';
 setTimeout(function(){card.scrollIntoView({behavior:'smooth',block:'start'});card.classList.add('share-target');setTimeout(function(){card.classList.remove('share-target');},2800);},250);
}
window.addEventListener('hashchange',openProject);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',openProject);else openProject();
})();
