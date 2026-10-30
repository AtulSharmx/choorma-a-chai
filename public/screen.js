// Counter token screen. ES5 only (old phones and smart TVs). Polls every 3 s: simplest thing that works everywhere.
(function () {
  var tokensEl = document.getElementById('tokens');
  var emptyEl = document.getElementById('empty');
  var hintEl = document.getElementById('sound-hint');
  var offlineEl = document.getElementById('offline');
  var ding = window.Audio ? new Audio('/ding.wav') : null;
  var soundOn = false;
  var known = null; // tokens on screen last time; null until the first load, so opening the page doesn't ding

  function play() {
    if (!ding) return;
    try {
      ding.currentTime = 0;
      var p = ding.play();
      if (p && p['catch']) p['catch'](function () {});
    } catch (e) {}
  }

  // Browsers only allow sound after someone touches the page.
  function enableSound() {
    if (soundOn || !ding) return;
    soundOn = true;
    hintEl.style.display = 'none';
    ding.volume = 0;
    play();
    setTimeout(function () {
      ding.volume = 1;
    }, 300);
  }
  document.addEventListener('click', enableSound);
  document.addEventListener('keydown', enableSound); // TV remotes
  document.addEventListener('touchstart', enableSound);

  function render(tokens) {
    var html = '';
    for (var i = 0; i < tokens.length; i++) {
      html += '<span class="token' + (i === tokens.length - 1 ? ' latest' : '') + '">#' + Number(tokens[i]) + '</span>';
    }
    tokensEl.innerHTML = html;
    emptyEl.style.display = tokens.length ? 'none' : 'block';
  }

  function poll() {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', '/api/screen?t=' + new Date().getTime());
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4) return;
      if (xhr.status === 200) {
        offlineEl.style.display = 'none';
        var tokens = JSON.parse(xhr.responseText).ready;
        var fresh = false;
        if (known) for (var i = 0; i < tokens.length; i++) if (known.indexOf(tokens[i]) === -1) fresh = true;
        if (fresh && soundOn) play();
        known = tokens;
        render(tokens);
      } else {
        offlineEl.style.display = 'inline';
      }
      setTimeout(poll, 3000);
    };
    xhr.send();
  }
  poll();
})();
