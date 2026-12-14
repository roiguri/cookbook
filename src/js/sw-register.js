if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/service-worker.js').then(
      function (registration) {
        if (registration?.scope) {
          console.log('ServiceWorker registration successful with scope: ', registration.scope);
        }
      },
      function (err) {
        console.log('ServiceWorker registration failed: ', err);
      },
    );
  });
}
