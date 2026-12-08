import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import {
  CollectionReference,
  DocumentReference,
  Firestore,
  getFirestore,
  Transaction,
  WhereFilterOp,
} from 'firebase-admin/firestore';
import { FirestoreDocuments } from './firestore.documents';

type Collection = keyof FirestoreDocuments;
type Sequence = Exclude<Collection, 'settings' | 'notes' | '_courseOrder' | '_recipeOrder' | '_sequences'>;
type IdRequest = { collection: Sequence; count?: number; requestedId?: number };

@Injectable()
export class FirestoreStore {
  private readonly db: Firestore;
  private readonly root: Firestore | DocumentReference;

  constructor() {
    const dev = process.env.FIRESTORE_SCOPE === 'dev';
    const local = process.env.MODE === 'DEV' || process.env.FUNCTIONS_EMULATOR === 'true';
    if (dev !== local || (process.env.FIRESTORE_SCOPE && !dev)) {
      throw new Error('En local, configure FIRESTORE_SCOPE=dev pour utiliser env/dev.');
    }
    const app = getApps().length ? getApp() : initializeApp({
      projectId: process.env.GCLOUD_PROJECT ?? 'mainecoorse',
    });
    this.db = getFirestore(app);
    this.db.settings({ ignoreUndefinedProperties: true });
    this.root = dev ? this.db.doc('env/dev') : this.db;
  }

  private collection<K extends Collection>(name: K): CollectionReference<FirestoreDocuments[K]> {
    return this.root.collection(name).withConverter<FirestoreDocuments[K]>({
      toFirestore: data => data,
      fromFirestore: snapshot => snapshot.data() as FirestoreDocuments[K],
    });
  }

  doc<K extends Collection>(name: K, id: number | string): DocumentReference<FirestoreDocuments[K]> {
    const documentId = typeof id === 'string' && name === '_sequences' ? id : String(Number(id));
    return this.collection(name).doc(documentId);
  }

  async get<K extends Collection>(name: K, id: number, tx?: Transaction): Promise<FirestoreDocuments[K] | undefined> {
    const reference = this.doc(name, id);
    return (await (tx ? tx.get(reference) : reference.get())).data();
  }

  async getMany<K extends Collection>(
    name: K,
    ids: number[],
    tx?: Transaction,
  ): Promise<Map<number, FirestoreDocuments[K]>> {
    const uniqueIds = [...new Set(ids)];
    if (!uniqueIds.length) return new Map();
    const references = uniqueIds.map(id => this.doc(name, id));
    const snapshots = await (tx ? tx.getAll(...references) : this.db.getAll(...references));
    const documents = new Map<number, FirestoreDocuments[K]>();
    for (const snapshot of snapshots) {
      const data = snapshot.data() as FirestoreDocuments[K] | undefined;
      if (data) documents.set(Number(snapshot.id), data);
    }
    return documents;
  }

  async list<K extends Collection>(name: K): Promise<FirestoreDocuments[K][]> {
    return (await this.collection(name).get()).docs.map(document => document.data());
  }

  async find<K extends Collection>(
    name: K,
    field: keyof FirestoreDocuments[K] & string,
    operator: WhereFilterOp,
    value: unknown,
    tx?: Transaction,
  ): Promise<FirestoreDocuments[K][]> {
    const query = this.collection(name).where(field, operator, value);
    return (await (tx ? tx.get(query) : query.get())).docs.map(document => document.data());
  }

  transaction<T>(operation: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.runTransaction(operation);
  }

  catalogTransaction(operation: (tx: Transaction) => Promise<void>): Promise<void> {
    return this.transaction(async tx => {
      await operation(tx);
      tx.set(this.root.collection('_catalog').doc('current'), { version: randomUUID() });
    });
  }

  async allocate(tx: Transaction, requests: IdRequest[]): Promise<number[]> {
    const references = requests.map(({ collection }) => this.doc('_sequences', collection));
    const counters = await tx.getAll(...references);
    return counters.map((counter, index) => {
      const next = counter.data()?.next;
      if (next === undefined || !Number.isSafeInteger(next)) {
        throw new InternalServerErrorException(`Séquence Firestore manquante ou invalide pour ${counter.id}`);
      }
      const { requestedId, count = 1 } = requests[index];
      const first = requestedId === undefined ? next : Number(requestedId);
      if (!Number.isSafeInteger(first)) throw new BadRequestException('Identifiant numérique invalide');
      if (count > 0 && first + count > next) tx.update(counter.ref, { next: first + count });
      return first;
    });
  }
}
