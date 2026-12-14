// Promo stand-in for 'firebase/functions': canned AI extraction results after a short "thinking" delay.
export const getFunctions = () => ({});
export function httpsCallable(_fns, name) {
  return async () => {
    const res = await fetch(`/__promo/functions/${name}.json`);
    if (!res.ok)
      throw Object.assign(new Error(`[promo] no fixture for ${name}`), { code: 'internal' });
    const data = await res.json();
    const wait = globalThis.__PROMO_SCENE__?.functionDelayMs ?? 2500;
    await new Promise((r) => setTimeout(r, wait));
    return { data };
  };
}
