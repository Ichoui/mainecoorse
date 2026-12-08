import { Injectable } from '@nestjs/common';
import { FirestoreStore } from '../firestore/firestore.store';
import { NotesDto } from './notes.dto';

@Injectable()
export class NotesService {
  constructor(private readonly store: FirestoreStore) {}

  async getNotes(): Promise<string | undefined> {
    const current = await this.store.get('notes', 1);
    if (current) return current.notes || undefined;

    return this.store.transaction(async tx => {
      const note = await this.store.get('notes', 1, tx);
      if (note) return note.notes || undefined;

      tx.create(this.store.doc('notes', 1), { oneId: 1, notes: '' });
      return '';
    });
  }

  async postNotes({ notes }: NotesDto): Promise<string | undefined> {
    await this.store.doc('notes', 1).set({ oneId: 1, notes });
    return notes || undefined;
  }
}
