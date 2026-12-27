// Tiny bootstrap: the full chat UI/engine chunk loads only on first
// launcher interaction (or hover/focus prefetch), keeping pages fast.
const launcher = document.getElementById('chatLauncher');
if (launcher) {
  let loading = null;
  const load = (autopen) => {
    if (!loading) loading = import('./chatbot.js');
    return loading.then(() => {
      const root = document.getElementById('chatbot');
      if (autopen && root && document.getElementById('chatPanel').hidden)
        document.getElementById('chatLauncher').click();
    });
  };
  launcher.addEventListener('click', (e) => {
    if (!document.getElementById('chatbot').dataset.ready) { e.preventDefault(); load(true); }
  }, true);
  launcher.addEventListener('pointerenter', () => load(false), { once: true });
  launcher.addEventListener('focus', () => load(false), { once: true });
}
