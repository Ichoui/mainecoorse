import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CalendarItem } from '../../firestore/firestore.documents';
import { FirestoreStore } from '../../firestore/firestore.store';
import { CalendarItemsService } from '../calendar-items.service';
import { DiversDto } from './divers.dto';

@Injectable()
export class DiversService {
  constructor(
    private readonly store: FirestoreStore,
    private readonly calendar: CalendarItemsService,
  ) {}

  async getCalendarDiversItems(): Promise<CalendarItem[]> {
    return this.calendar.project(await this.store.list('divers'));
  }

  async putCalendarDiversItem(input: DiversDto): Promise<CalendarItem[]> {
    const count = Math.max(0, Math.ceil(input.quantity || 1));
    if (!Number.isSafeInteger(count)) throw new BadRequestException('Quantité invalide');
    if (!count) return this.getCalendarDiversItems();

    await this.store.transaction(async tx => {
      const reference = await this.calendar.reference(input.itemId, input.type, tx);
      const [first] = await this.store.allocate(tx, [{ collection: 'divers', count }]);
      for (let id = first; id < first + count; id++) {
        tx.create(this.store.doc('divers', id), { id, ...reference });
      }
    });
    return this.getCalendarDiversItems();
  }

  async deleteCalendarDiversItem(id: number): Promise<void> {
    await this.store.transaction(async tx => {
      if (!await this.store.get('divers', id, tx)) throw new NotFoundException('Problème de supression dans les jours');
      tx.delete(this.store.doc('divers', id));
    });
  }
}
