import { doc, getFirestore, setDoc } from 'firebase/firestore';

const env = import.meta.env;
const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
export const productionPreview = env.DEV ? env.VITE_DEBUG_PROD_MODE === 'true' : loopback;
const dev = env.DEV && !productionPreview;

export function appDocument(collection: '_catalog' | 'websocket', id: string) {
  const path = `${collection}/${id}`;
  return doc(getFirestore(), dev ? `env/dev/${path}` : path);
}

export async function notifyCoursesChanged(): Promise<void> {
  if (productionPreview) return;
  await setDoc(appDocument('websocket', 'io'), { date: new Date() });
}
