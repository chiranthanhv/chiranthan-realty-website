document.querySelectorAll('.article table').forEach(function(t){var hint=document.createElement('p');hint.className='table-hint';hint.textContent=document.body.dataset.tableHint;var wrap=document.createElement('div');wrap.className='table-scroll';wrap.setAttribute('tabindex','0');wrap.setAttribute('role','region');wrap.setAttribute('aria-label',document.body.dataset.tableRegionLabel);t.parentNode.insertBefore(hint,t);t.parentNode.insertBefore(wrap,t);wrap.appendChild(t);});
(function(){var burger=document.querySelector('.burger'),menu=document.getElementById('blog-menu');
if(!burger||!menu)return;
function setOpen(open){menu.classList.toggle('open',open);burger.setAttribute('aria-expanded',open?'true':'false');burger.setAttribute('aria-label',open?burger.dataset.closeLabel:burger.dataset.openLabel);}
burger.addEventListener('click',function(e){e.stopPropagation();setOpen(!menu.classList.contains('open'));});
menu.addEventListener('click',function(e){if(e.target.closest('a'))setOpen(false);});
document.addEventListener('click',function(e){if(menu.classList.contains('open')&&!e.target.closest('header'))setOpen(false);});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&menu.classList.contains('open')){setOpen(false);burger.focus();}});
window.addEventListener('resize',function(){if(window.innerWidth>860)setOpen(false);});
})();
