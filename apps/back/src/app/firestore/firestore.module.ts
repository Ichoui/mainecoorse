import { Global, Module } from '@nestjs/common';
import { FirestoreStore } from './firestore.store';

@Global()
@Module({ providers: [FirestoreStore], exports: [FirestoreStore] })
export class FirestoreModule {}
