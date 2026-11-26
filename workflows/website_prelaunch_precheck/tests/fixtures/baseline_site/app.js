const email = document.querySelector('#email');

email?.addEventListener('input', () => {
  // Modern listener only; no legacy APIs in this fixture.
});

export function ping() {
  return fetch('/api/ping', { method: 'GET' }).catch(() => null);
}