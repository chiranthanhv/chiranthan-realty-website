document.querySelectorAll('img[data-clone-src]').forEach(function(im){
  var src=document.querySelector(im.getAttribute('data-clone-src'));
  if(src&&src.getAttribute('src'))im.src=src.getAttribute('src');
});
var menuBtn=document.getElementById('menuBtn'),nav=document.getElementById('mainNav');
function fill(t,v){return t.replace(/\{(\w+)\}/g,function(_,k){return String(v[k]??'');});}
function closeMenu(){
  nav.classList.remove('open');
  menuBtn.setAttribute('aria-expanded','false');
  menuBtn.setAttribute('aria-label',menuBtn.dataset.openLabel);
  menuBtn.innerHTML="<svg class='ic' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' aria-hidden='true'><path d='M4 6h16M4 12h16M4 18h16'/></svg>";
}
menuBtn.addEventListener('click',function(){
  var open=nav.classList.toggle('open');
  menuBtn.setAttribute('aria-expanded',open);
  menuBtn.setAttribute('aria-label',open?menuBtn.dataset.closeLabel:menuBtn.dataset.openLabel);
  menuBtn.innerHTML=open?"<svg class='ic' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' aria-hidden='true'><path d='M18 6 6 18M6 6l12 12'/></svg>":"<svg class='ic' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' aria-hidden='true'><path d='M4 6h16M4 12h16M4 18h16'/></svg>";
});
nav.addEventListener('click',function(e){if(e.target.tagName==='A')closeMenu();});
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeMenu();});
document.addEventListener('click',function(e){
  if(nav.classList.contains('open')&&!e.target.closest('header'))closeMenu();
});
window.addEventListener('resize',function(){if(window.innerWidth>980)closeMenu();});

var chips=document.querySelectorAll('.chip'),cards=document.querySelectorAll('#projectGrid .card');
chips.forEach(function(chip){chip.addEventListener('click',function(){
  chips.forEach(function(c){c.setAttribute('aria-pressed','false');});
  chip.setAttribute('aria-pressed','true');
  var f=chip.getAttribute('data-filter'),shown=0;
  cards.forEach(function(card){
    var show=(f==='all'||card.getAttribute('data-cat')===f);
    card.style.display=show?'':'none'; if(show)shown++;
  });
  var fc=document.getElementById('filterCount');
  fc.textContent=f==='all'?fill(fc.dataset.allTemplate,{count:shown}):
    fill(fc.dataset.template,{count:shown,categoryLabel:JSON.parse(fc.dataset.categoryLabels)[f]||f,plural:shown===1?'':'s'});
});});

var projectSelect=document.getElementById('fProject');
var formData=JSON.parse(document.getElementById('enquiryForm').dataset.formData);
var formMessages=formData.messages;
function showSelected(p){
  var el=document.getElementById('selectedProject');
  el.textContent=fill(formMessages.selectedTemplate,{project:p});
  el.classList.add('show');
}
projectSelect.addEventListener('change',function(){showSelected(projectSelect.value);});
var visitInput=document.getElementById('fVisit');
var _now=new Date();visitInput.min=_now.getFullYear()+'-'+String(_now.getMonth()+1).padStart(2,'0')+'-'+String(_now.getDate()).padStart(2,'0');
document.querySelectorAll('button.enq[data-project]').forEach(function(btn){btn.addEventListener('click',function(){
  var p=btn.getAttribute('data-project');
  for(var i=0;i<projectSelect.options.length;i++){
    if(projectSelect.options[i].text===p||projectSelect.options[i].text.indexOf(p+' ')===0||projectSelect.options[i].text.indexOf(p+' —')===0){projectSelect.selectedIndex=i;break;}
  }
  showSelected(p);
  document.getElementById('enquire').scrollIntoView({behavior:'smooth'});
  setTimeout(function(){document.getElementById('fName').focus({preventScroll:true});},700);
});});

document.getElementById('enquiryForm').addEventListener('submit',function(e){
  e.preventDefault();
  var name=document.getElementById('fName').value.trim();
  var phone=document.getElementById('fPhone').value.trim();
  var err=document.getElementById('formError');
  function fail(msg,id){err.textContent=msg;err.classList.add('show');var f=document.getElementById(id);f.setAttribute('aria-invalid','true');f.focus();}
  if(!name)return fail(formMessages.nameRequired,'fName');
  var digits=phone.replace(/\D/g,'');if(digits.length===12&&digits.indexOf('91')===0)digits=digits.slice(2);if(digits.length===11&&digits.charAt(0)==='0')digits=digits.slice(1);
  if(digits.length!==10)
    return fail(formMessages.phoneInvalid,'fPhone');
  err.classList.remove('show');
  document.getElementById('fName').removeAttribute('aria-invalid');
  document.getElementById('fPhone').removeAttribute('aria-invalid');
  var project=projectSelect.value;
  var date=document.getElementById('fVisit').value;
  var time=document.getElementById('fTime').value;
  var msg=document.getElementById('fMsg').value.trim();
  var lines=[fill(formMessages.whatsappGreetingTemplate,{name:name}),
    fill(formMessages.whatsappInterestTemplate,{project:project})];
  if(date)lines.push(fill(formMessages.whatsappVisitTemplate,{date:date,time:time}));
  if(msg)lines.push(msg);
  lines.push(fill(formMessages.whatsappPhoneTemplate,{phone:phone}));
  window.open('https://wa.me/'+formData.whatsappNumber+'?text='+encodeURIComponent(lines.join('\n')),'_blank');
});
var floatCta=document.getElementById('floatCta'),ctaBlocked=false;
function updateFloat(){floatCta.classList.toggle('show',window.scrollY>650&&!ctaBlocked);}
window.addEventListener('scroll',updateFloat,{passive:true});
if('IntersectionObserver' in window){
  var visible=new Set();
  var io=new IntersectionObserver(function(entries){
    entries.forEach(function(en){en.isIntersecting?visible.add(en.target):visible.delete(en.target);});
    ctaBlocked=visible.size>0;updateFloat();
  },{threshold:.12});
  io.observe(document.getElementById('enquire'));io.observe(document.querySelector('footer'));
}
updateFloat();

['fName','fPhone'].forEach(function(id){document.getElementById(id).addEventListener('input',function(){this.removeAttribute('aria-invalid');});});
var backTop=document.getElementById('backTop');
function updateBackTop(){backTop.classList.toggle('show',window.scrollY>1200);}
window.addEventListener('scroll',updateBackTop,{passive:true});updateBackTop();
backTop.addEventListener('click',function(){window.scrollTo({top:0,behavior:'smooth'});});
if('IntersectionObserver' in window){
  var navLinks={};
  nav.querySelectorAll('a[href^="#"]').forEach(function(a){navLinks[a.getAttribute('href').slice(1)]=a;});
  var spy=new IntersectionObserver(function(entries){
    entries.forEach(function(en){
      if(!en.isIntersecting)return;
      Object.keys(navLinks).forEach(function(k){navLinks[k].classList.remove('active');navLinks[k].removeAttribute('aria-current');});
      var a=navLinks[en.target.id];
      if(a){a.classList.add('active');a.setAttribute('aria-current','true');}
    });
  },{rootMargin:'-40% 0px -55% 0px'});
  JSON.parse(menuBtn.dataset.spySections).forEach(function(id){
    var el=document.getElementById(id);if(el)spy.observe(el);
  });
}
