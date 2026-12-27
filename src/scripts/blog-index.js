var countEl=document.getElementById('count');var cat=countEl.dataset.allCategory,shown=Number(countEl.dataset.pageSize);
function apply(){var q=document.getElementById('q').value.toLowerCase(),n=0,vis=0;
document.querySelectorAll('.card').forEach(function(c){var ok=(cat===countEl.dataset.allCategory||c.dataset.cat===cat)&&c.dataset.text.indexOf(q)>-1;if(ok){n++;if(vis<shown){c.style.display='';vis++;}else{c.style.display='none';}}else{c.style.display='none';}});
document.getElementById('empty').style.display=n?'none':'block';
countEl.textContent=n+' '+(n===1?countEl.dataset.countSingular:countEl.dataset.countPlural);
document.getElementById('more').style.display=n>shown?'':'none';}
document.getElementById('more').addEventListener('click',function(){shown+=Number(countEl.dataset.pageSize);apply();});
document.getElementById('q').addEventListener('input',function(){shown=Number(countEl.dataset.pageSize);apply();});
document.querySelectorAll('.chip[data-cat]').forEach(function(b){b.addEventListener('click',function(){cat=b.dataset.cat;shown=Number(countEl.dataset.pageSize);document.querySelectorAll('.chip[data-cat]').forEach(function(x){var on=x===b;x.classList.toggle('active',on);x.setAttribute('aria-pressed',on?'true':'false');});apply();});});
apply();
// Cards are generated from posts.json at build time (single JSON source, no extra
// ~300KB fetch on every mobile visit); search/filter runs on the rendered cards.
