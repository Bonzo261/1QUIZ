// Google Cast: zender (quizmaster-laptop in Chrome) en ontvanger (de Chromecast zelf, pagina /cast).
export const CAST_NS = 'urn:x-cast:nl.1con.quiz';

const loadScript = (src) => new Promise((resolve, reject) => {
  const s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = reject;
  document.head.appendChild(s);
});

// ---------- zender ----------
let senderReady = null;
export function initSender(appId) {
  if (!appId || !/Chrome/.test(navigator.userAgent)) return Promise.resolve(false);
  senderReady ||= new Promise((resolve) => {
    window.__onGCastApiAvailable = (ok) => {
      if (!ok || !window.cast?.framework) return resolve(false);
      const ctx = window.cast.framework.CastContext.getInstance();
      ctx.setOptions({ receiverApplicationId: appId, autoJoinPolicy: window.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED });
      resolve(true);
    };
    loadScript('https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1').catch(() => resolve(false));
  });
  return senderReady;
}

// Spelcode naar de Chromecast sturen zodra er een sessie is (en opnieuw bij elke nieuwe sessie)
export function watchCastSession(getCode, onState) {
  const fw = window.cast?.framework; if (!fw) return () => {};
  const ctx = fw.CastContext.getInstance();
  const send = () => {
    const s = ctx.getCurrentSession();
    const code = getCode();
    if (s && code) s.sendMessage(CAST_NS, { code }).catch(() => {});
  };
  const onSession = (e) => {
    onState?.(e.sessionState);
    if ([fw.SessionState.SESSION_STARTED, fw.SessionState.SESSION_RESUMED].includes(e.sessionState)) send();
  };
  ctx.addEventListener(fw.CastContextEventType.SESSION_STATE_CHANGED, onSession);
  onState?.(ctx.getSessionState());
  return { send, stop: () => ctx.removeEventListener(fw.CastContextEventType.SESSION_STATE_CHANGED, onSession) };
}

// ---------- ontvanger ----------
export async function startReceiver(onCode) {
  await loadScript('https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js');
  const fw = window.cast.framework;
  const ctx = fw.CastReceiverContext.getInstance();
  ctx.addCustomMessageListener(CAST_NS, (e) => { const code = e.data?.code; if (code) onCode(String(code)); });
  const options = new fw.CastReceiverOptions();
  options.disableIdleTimeout = true; // het scherm blijft aan, ook zonder media
  options.customNamespaces = { [CAST_NS]: fw.system.MessageType.JSON };
  ctx.start(options);
}
