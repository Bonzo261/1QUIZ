// REST-aanroepen naar de server en een gedeelde socket-verbinding.
import { io } from 'socket.io-client';
import { useCallback, useEffect, useRef, useState } from 'react';

const KEY = 'quiz-admin-key';
export const getKey = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
export const setKey = (k) => { try { k ? localStorage.setItem(KEY, k) : localStorage.removeItem(KEY); } catch {} };

export async function api(path, { method = 'GET', body, form } = {}) {
  const res = await fetch(path, {
    method,
    headers: { 'x-quiz-key': getKey(), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: form || (body ? JSON.stringify(body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Fout ${res.status}`), { status: res.status });
  return data;
}

export function uploadFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/media');
    xhr.setRequestHeader('x-quiz-key', getKey());
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      try {
        const d = JSON.parse(xhr.responseText);
        xhr.status < 300 ? resolve(d) : reject(new Error(d.error || 'Upload mislukt'));
      } catch { reject(new Error('Upload mislukt')); }
    };
    xhr.onerror = () => reject(new Error('Upload mislukt'));
    const fd = new FormData(); fd.append('file', file); xhr.send(fd);
  });
}

let socket;
export function getSocket() {
  if (!socket) socket = io({ transports: ['websocket', 'polling'] });
  return socket;
}

// Ontvangt de spelstatus en houdt het tijdsverschil met de server bij
export function useGameState(hello) {
  const [state, setState] = useState(null);
  const [connected, setConnected] = useState(false);
  const offset = useRef(0);
  const helloRef = useRef(hello);
  helloRef.current = hello;
  useEffect(() => {
    const s = getSocket();
    const onState = (st) => { offset.current = st.serverNow - Date.now(); setState(st); };
    const onConnect = () => { setConnected(true); helloRef.current?.(s); };
    const onDisconnect = () => setConnected(false);
    s.on('state', onState);
    s.on('connect', onConnect);
    s.on('disconnect', onDisconnect);
    if (s.connected) onConnect();
    return () => { s.off('state', onState); s.off('connect', onConnect); s.off('disconnect', onDisconnect); };
  }, []);
  const now = useCallback(() => Date.now() + offset.current, []);
  return { state, connected, now };
}

export function emit(event, payload) {
  return new Promise((resolve) => getSocket().emit(event, payload, (r) => resolve(r || {})));
}
