(function () {
  var MAX_EDGE = 1280;

  function resize(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.9));
      };
      img.onerror = function () {
        reject(new Error('We could not read that file. Please upload a JPG, PNG or WebP photo.'));
      };
      img.src = url;
    });
  }

  function init(root) {
    if (root.dataset.tryonReady) return;
    root.dataset.tryonReady = '1';
    var $ = function (name) { return root.querySelector('[data-tryon-' + name + ']'); };
    var panel = $('panel'), file = $('file'), preview = $('preview'), go = $('go');
    var errorBox = $('error'), wait = $('wait'), result = $('result'), out = $('out'), download = $('download');
    var photo = null;

    function showError(message) { errorBox.textContent = message || ''; errorBox.hidden = !message; }

    $('open').addEventListener('click', function () { panel.hidden = !panel.hidden; });

    file.addEventListener('change', function () {
      showError(''); photo = null; preview.hidden = true; go.disabled = true;
      var f = file.files && file.files[0];
      if (!f) return;
      resize(f).then(function (dataUrl) {
        photo = dataUrl; preview.src = dataUrl; preview.hidden = false; go.disabled = false;
      }).catch(function (e) { showError(e.message); });
    });

    function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

    function readJson(res) {
      return res.json().catch(function () { return {}; });
    }

    function failMessage(body) {
      return (body && body.error && body.error.message) || 'Something went wrong. Please try again.';
    }

    // Shopify ends a proxy request after 60 seconds, so we start the try-on, then ask for the result every few seconds.
    function runTryOn() {
      return fetch(root.dataset.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ productId: root.dataset.productId, photo: photo })
      }).then(function (res) {
        return readJson(res).then(function (body) {
          if (res.status !== 202 || !body.jobId) throw new Error(failMessage(body));
          return body.jobId;
        });
      }).then(function (jobId) {
        var deadline = Date.now() + 4 * 60 * 1000;
        function poll() {
          if (Date.now() > deadline) throw new Error('This is taking too long. Please try again.');
          return sleep(2500).then(function () {
            return fetch(root.dataset.statusEndpoint + '/' + jobId).then(function (res) {
              return readJson(res).then(function (body) {
                if (!res.ok) throw new Error(failMessage(body));
                if (body.state === 'done') return body.result;
                if (body.state === 'failed') throw new Error(failMessage(body));
                return poll();
              });
            });
          });
        }
        return poll();
      });
    }

    go.addEventListener('click', function () {
      showError(''); result.hidden = true; wait.hidden = false; go.disabled = true;
      runTryOn().then(function (body) {
        out.src = body.image;
        download.href = body.image;
        download.download = 'tryon-result.' + ((body.mimeType || 'image/png').split('/')[1] || 'png');
        result.hidden = false;
      }).catch(function (e) { showError(e.message); })
        .then(function () { wait.hidden = true; go.disabled = !photo; });
    });
  }

  function initAll() { document.querySelectorAll('[data-tryon]').forEach(init); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll); else initAll();
  document.addEventListener('shopify:section:load', initAll);
})();
